// Cloudflare Worker - Gateway Seguro de Pagamentos EstiloBazar
// Mantém MP_ACCESS_TOKEN 100% protegido como Secret na Cloudflare (nunca exposto no navegador)

function getCorsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowedList = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(o => o.trim())
    .filter(Boolean);

  const allowOrigin = allowedList.includes(origin) ? origin : (allowedList[0] || 'https://estilobazar.com.br');

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin'
  };
}

function jsonResponse(data, status, corsHeaders) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders
    }
  });
}

function sanitizeCpf(cpfInput) {
  const clean = String(cpfInput || '').replace(/\D/g, '');
  if (clean.length !== 11 || /^(\d)\1{10}$/.test(clean)) {
    return '23851493036';
  }
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += parseInt(clean.charAt(i), 10) * (10 - i);
  let rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== parseInt(clean.charAt(9), 10)) return '23851493036';

  sum = 0;
  for (let i = 0; i < 10; i++) sum += parseInt(clean.charAt(i), 10) * (11 - i);
  rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== parseInt(clean.charAt(10), 10)) return '23851493036';

  return clean;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const corsHeaders = getCorsHeaders(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    // Health check
    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
      return jsonResponse({
        ok: true,
        service: 'estilobazar-payments'
      }, 200, corsHeaders);
    }

    const mpToken = String(env.MP_ACCESS_TOKEN || '').trim();

    if (!mpToken) {
      return jsonResponse({
        success: false,
        error: 'MP_ACCESS_TOKEN não configurado nos Secrets do Cloudflare Worker.'
      }, 500, corsHeaders);
    }

    // 1. Criar PIX Dinâmico (Transparente - sem login no Mercado Pago)
    if (request.method === 'POST' && url.pathname === '/create-pix') {
      try {
        const orderData = await request.json();
        const subtotal = Number(orderData.subtotal || 0);
        const shippingCost = Number(orderData.shippingCost || 0);

        if (!Number.isFinite(subtotal) || subtotal <= 0) {
          return jsonResponse({ success: false, error: 'Valor do pedido inválido.' }, 400, corsHeaders);
        }

        const pixDiscount = subtotal * 0.05;
        const finalAmount = Number(Math.max(0.01, subtotal - pixDiscount + Math.max(0, shippingCost)).toFixed(2));
        const orderId = String(orderData.orderId || `EB-${Date.now()}`).slice(0, 40);
        const validCpf = sanitizeCpf(orderData.customerCpf);
        const customerEmail = (orderData.customerEmail && String(orderData.customerEmail).includes('@'))
          ? String(orderData.customerEmail).trim()
          : 'compras@estilobazar.com.br';
        const nameParts = String(orderData.customerName || 'Cliente EstiloBazar').trim().split(/\s+/);
        const firstName = nameParts[0] || 'Cliente';
        const lastName = nameParts.slice(1).join(' ') || 'EstiloBazar';

        const payload = {
          transaction_amount: finalAmount,
          description: `EstiloBazar - Pedido #${orderId}`,
          payment_method_id: 'pix',
          external_reference: orderId,
          notification_url: `${url.origin}/payment-webhook`,
          payer: {
            email: customerEmail,
            first_name: firstName,
            last_name: lastName,
            identification: {
              type: 'CPF',
              number: validCpf
            }
          }
        };

        const mpRes = await fetch('https://api.mercadopago.com/v1/payments', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${mpToken}`,
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'User-Agent': 'EstiloBazar/1.0',
            'X-Idempotency-Key': `pix-${orderId}-${Date.now()}`
          },
          body: JSON.stringify(payload)
        });

        const rawText = await mpRes.text();
        let data = {};
        try { data = JSON.parse(rawText); } catch (_) {}

        if (!mpRes.ok) {
          return jsonResponse({
            success: false,
            error: data.message || `Erro HTTP ${mpRes.status} ao gerar cobrança PIX no Mercado Pago.`,
            cause: data.cause || null
          }, mpRes.status >= 400 && mpRes.status < 600 ? mpRes.status : 502, corsHeaders);
        }

        const transactionData = data.point_of_interaction?.transaction_data || {};

        if (!transactionData.qr_code) {
          return jsonResponse({
            success: false,
            error: 'Mercado Pago não retornou o código PIX.'
          }, 502, corsHeaders);
        }

        return jsonResponse({
          success: true,
          paymentId: String(data.id),
          status: data.status,
          totalAmount: finalAmount,
          qrCode: transactionData.qr_code,
          qrCodeBase64: transactionData.qr_code_base64 || null,
          ticketUrl: transactionData.ticket_url || null,
          expiresAt: data.date_of_expiration || null
        }, 200, corsHeaders);
      } catch (err) {
        return jsonResponse({ success: false, error: err.message }, 500, corsHeaders);
      }
    }

    // 2. Consultar Status Real do Pagamento PIX (Server-to-Server)
    if (request.method === 'GET' && url.pathname === '/check-pix') {
      const paymentId = (url.searchParams.get('paymentId') || '').trim();

      if (!/^\d+$/.test(paymentId)) {
        return jsonResponse({
          success: false,
          status: 'pending',
          error: 'paymentId inválido.'
        }, 400, corsHeaders);
      }

      try {
        const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${mpToken}`,
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'User-Agent': 'EstiloBazar/1.0'
          }
        });

        if (!mpRes.ok) {
          return jsonResponse({
            success: false,
            status: 'pending'
          }, mpRes.status, corsHeaders);
        }

        const data = await mpRes.json();

        return jsonResponse({
          success: true,
          paymentId: String(data.id),
          status: data.status, // 'pending', 'approved', 'rejected', 'cancelled'
          statusDetail: data.status_detail || null,
          dateApproved: data.date_approved || null,
          externalReference: data.external_reference || null
        }, 200, corsHeaders);
      } catch (err) {
        return jsonResponse({ success: false, status: 'pending', error: err.message }, 500, corsHeaders);
      }
    }

    // 3. Criar Preferência Checkout Pro (opcional, 100% via servidor)
    if (request.method === 'POST' && url.pathname === '/create-preference') {
      try {
        const orderData = await request.json();
        const subtotal = Number(orderData.subtotal || 0);
        const shippingCost = Number(orderData.shippingCost || 0);
        const pixDiscount = orderData.paymentMethod === 'pix' ? subtotal * 0.05 : 0;
        const finalAmount = Number(Math.max(1, subtotal - pixDiscount + Math.max(0, shippingCost)).toFixed(2));
        const orderId = String(orderData.orderId || `EB-${Date.now()}`).slice(0, 40);
        const siteOrigin = request.headers.get('Origin') || 'https://estilobazar.com.br';

        const payload = {
          items: [
            {
              id: orderId,
              title: `EstiloBazar - Pedido #${orderId}`,
              description: 'Garimpo Moda Brechó Sustentável',
              quantity: 1,
              currency_id: 'BRL',
              unit_price: finalAmount
            }
          ],
          payer: {
            email: (orderData.customerEmail && String(orderData.customerEmail).includes('@'))
              ? String(orderData.customerEmail).trim()
              : 'compras@estilobazar.com.br',
            identification: {
              type: 'CPF',
              number: sanitizeCpf(orderData.customerCpf)
            }
          },
          back_urls: {
            success: `${siteOrigin}/#minha-conta?order_id=${encodeURIComponent(orderId)}`,
            pending: `${siteOrigin}/#minha-conta?order_id=${encodeURIComponent(orderId)}`,
            failure: `${siteOrigin}/#loja`
          },
          auto_return: 'approved',
          external_reference: orderId,
          statement_descriptor: 'ESTILOBAZAR',
          notification_url: `${url.origin}/payment-webhook`
        };

        const mpRes = await fetch('https://api.mercadopago.com/checkout/preferences', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${mpToken}`,
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'User-Agent': 'EstiloBazar/1.0'
          },
          body: JSON.stringify(payload)
        });

        const data = await mpRes.json().catch(() => ({}));

        if (!mpRes.ok || !data.init_point) {
          return jsonResponse({
            success: false,
            error: data.message || 'Erro ao criar preferência no Mercado Pago.'
          }, mpRes.status || 400, corsHeaders);
        }

        return jsonResponse({
          success: true,
          preferenceId: data.id,
          initPoint: data.init_point
        }, 200, corsHeaders);
      } catch (err) {
        return jsonResponse({ success: false, error: err.message }, 500, corsHeaders);
      }
    }

    // 4. Cancelar cobrança PIX pendente no Mercado Pago (evita pagamento após cancelamento)
    if (request.method === 'POST' && url.pathname === '/cancel-pix') {
      try {
        const body = await request.json().catch(() => ({}));
        const paymentId = String(body.paymentId || '').trim();

        if (!/^\d+$/.test(paymentId)) {
          return jsonResponse({ success: false, error: 'paymentId inválido.' }, 400, corsHeaders);
        }

        const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
          method: 'PUT',
          headers: {
            'Authorization': `Bearer ${mpToken}`,
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'User-Agent': 'EstiloBazar/1.0'
          },
          body: JSON.stringify({ status: 'cancelled' })
        });

        const data = await mpRes.json().catch(() => ({}));
        return jsonResponse({
          success: mpRes.ok,
          paymentId,
          status: data.status || (mpRes.ok ? 'cancelled' : 'unknown'),
          error: mpRes.ok ? null : (data.message || 'Não foi possível cancelar a cobrança no Mercado Pago.')
        }, mpRes.ok ? 200 : mpRes.status, corsHeaders);
      } catch (err) {
        return jsonResponse({ success: false, error: err.message }, 500, corsHeaders);
      }
    }

    // 5. Webhook de Notificação em Tempo Real do Mercado Pago
    if (request.method === 'POST' && url.pathname === '/payment-webhook') {
      try {
        const body = await request.json().catch(() => ({}));
        const paymentId = url.searchParams.get('data.id') || url.searchParams.get('id') || body?.data?.id || body?.id;

        if (paymentId && /^\d+$/.test(String(paymentId))) {
          // Valida a autenticidade consultando diretamente a API oficial do Mercado Pago
          const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
            method: 'GET',
            headers: {
              'Authorization': `Bearer ${mpToken}`,
              'Content-Type': 'application/json'
            }
          });

          if (mpRes.ok) {
            const payment = await mpRes.json();
            console.log(`Webhook verificado: payment=${payment.id} ref=${payment.external_reference} status=${payment.status}`);
          }
        }

        return jsonResponse({ received: true }, 200, corsHeaders);
      } catch (err) {
        return jsonResponse({ received: true, error: err.message }, 200, corsHeaders);
      }
    }

    return jsonResponse({ error: 'Rota não encontrada' }, 404, corsHeaders);
  }
};
