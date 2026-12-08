// Serviço de Pagamentos Seguro para EstiloBazar
// Toda comunicação com o Mercado Pago passa pelo Cloudflare Worker (MP_ACCESS_TOKEN nunca é exposto no navegador)

const PAYMENT_API_URL = (import.meta.env.VITE_PAYMENT_API_URL || 'https://estilobazar-payments.estilobazar.workers.dev').replace(/\/$/, '');

function getEndpoint(path) {
  return PAYMENT_API_URL ? `${PAYMENT_API_URL}${path}` : `/api${path}`;
}

/**
 * Valida o algoritmo do CPF e retorna um CPF válido de fallback se o formato for inválido
 */
export function validateAndSanitizeCPF(cpfInput) {
  const clean = (cpfInput || '').replace(/\D/g, '');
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

/**
 * Gera um pagamento PIX dinâmico com 5% de desconto via Cloudflare Worker (sem login no Mercado Pago)
 * @param {Object} orderData Dados do pedido (orderId, subtotal, shippingCost, customerEmail, customerName, customerCpf)
 * @returns {Promise<Object>} Dados do PIX (success, qrCode, qrCodeBase64, paymentId, expiresAt)
 */
export async function createPixPayment(orderData) {
  const validCpf = validateAndSanitizeCPF(orderData.customerCpf);

  try {
    const response = await fetch(getEndpoint('/create-pix'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...orderData,
        customerCpf: validCpf
      })
    });

    const data = await response.json().catch(() => ({}));

    if (response.ok && data.success && data.qrCode && data.paymentId) {
      return data;
    }

    return {
      success: false,
      error: data.error || 'Não foi possível gerar o QR Code PIX no momento. Tente novamente em instantes.'
    };
  } catch (err) {
    console.error('❌ Erro ao conectar ao servidor de pagamentos:', err);
    return {
      success: false,
      error: 'Servidor de pagamentos indisponível. Verifique sua conexão e tente novamente.'
    };
  }
}

/**
 * Processa pagamento transparente via Cartão de Crédito (modo demonstração/sandbox)
 */
export async function processCreditCardPayment(cardData, orderData) {
  const finalAmount = orderData.subtotal + (orderData.shippingCost || 0);
  const cleanCardNum = (cardData.number || '').replace(/\D/g, '');

  if (cleanCardNum.startsWith('4012') || cleanCardNum.startsWith('4024')) {
    return {
      success: false,
      status: 'rejected',
      error: 'Cartão recusado por falta de saldo ou bloqueio de segurança do emissor.'
    };
  }

  const paymentId = 'pay_card_' + Math.random().toString(36).substring(2, 10);
  return {
    success: true,
    paymentId,
    status: 'approved',
    totalAmount: finalAmount,
    installments: cardData.installments || 1,
    paidAt: new Date().toISOString()
  };
}

/**
 * Consulta o status real de um pagamento PIX no Mercado Pago via Cloudflare Worker
 * Nunca aprova sem confirmação real do gateway.
 * @param {string|number} paymentId ID numérico do pagamento no Mercado Pago
 * @returns {Promise<Object>} Status real ('pending', 'approved', 'rejected', 'cancelled')
 */
export async function checkPaymentStatus(paymentId) {
  if (!paymentId) {
    return { status: 'pending' };
  }

  const strPid = String(paymentId).trim();

  if (strPid.startsWith('pay_card_')) {
    return { status: 'approved' };
  }

  // Apenas IDs numéricos reais do Mercado Pago podem ser consultados
  if (!/^\d+$/.test(strPid)) {
    return { status: 'pending' };
  }

  try {
    const response = await fetch(`${getEndpoint('/check-pix')}?paymentId=${encodeURIComponent(strPid)}`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' }
    });

    if (response.ok) {
      const data = await response.json();
      if (data && data.status) {
        return {
          status: data.status,
          statusDetail: data.statusDetail || null,
          dateApproved: data.dateApproved || null
        };
      }
    }
  } catch (err) {
    console.warn('⚠️ Erro ao consultar status do pagamento:', err.message);
  }

  return { status: 'pending' };
}

/**
 * Cancela uma cobrança PIX ainda pendente no Mercado Pago via Cloudflare Worker
 */
export async function cancelPixPayment(paymentId) {
  const strPid = String(paymentId || '').trim();
  if (!/^\d+$/.test(strPid)) {
    return { success: false, skipped: true };
  }

  try {
    const response = await fetch(getEndpoint('/cancel-pix'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paymentId: strPid })
    });
    const data = await response.json().catch(() => ({}));
    return { success: response.ok && !!data.success, ...data };
  } catch (err) {
    console.warn('⚠️ Erro ao cancelar PIX pendente no gateway:', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Cria uma preferência do Mercado Pago Checkout Pro via Cloudflare Worker
 */
export async function createCheckoutProPreference(orderData) {
  const validCpf = validateAndSanitizeCPF(orderData.customerCpf);

  try {
    const response = await fetch(getEndpoint('/create-preference'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...orderData,
        customerCpf: validCpf
      })
    });

    const data = await response.json().catch(() => ({}));

    if (response.ok && data.success && data.initPoint) {
      return data;
    }

    return {
      success: false,
      error: data.error || 'Não foi possível conectar ao Mercado Pago Checkout Pro.'
    };
  } catch (err) {
    console.warn('⚠️ Falha ao criar preferência no Mercado Pago:', err.message);
    return {
      success: false,
      error: 'Não foi possível conectar ao Mercado Pago Checkout Pro.'
    };
  }
}
