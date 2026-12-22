import { openOrdersModal } from './ordersModal.js';
import { openForgotPasswordModal } from './passwordResetModal.js';
import { getCart, getFavorites, addToCart, showToast } from '../utils/storage.js';
import {
  checkPaymentStatus,
  cancelPixPayment,
  createPixPayment,
  processCreditCardPayment,
  createCheckoutProPreference
} from '../services/paymentService.js';
import {
  getCachedCustomer,
  setCachedCustomer,
  loginCustomerAccount,
  registerCustomerAccount,
  logoutCustomerAccount,
  changeCustomerPassword,
  evaluatePasswordStrength,
  updateCustomerProfile,
  getCustomerOrdersFromFirestore,
  updateOrderInFirestore,
  savePixCache,
  getPixCache
} from '../services/customerService.js';

let activeAccountTab = 'pedidos'; // 'pedidos' | 'consignacao' | 'favoritos' | 'dados'
let isAuthModeLogin = true;
let ordersSyncedFromFirestore = false;

// Estado do usuário cliente (sincronizado com Firebase Auth + Firestore)
function getCustomerUser() {
  return getCachedCustomer();
}

function setCustomerUser(userObj) {
  setCachedCustomer(userObj);
}

// Dados de simulação inspirados no Portal do Cliente do Brechó Capricho à Toa
const sampleConsignmentItems = [
  { id: 'cs-1', title: 'Casaco Sobretudo Lã Batida', brand: 'Zara', price: 220.00, status: 'Em Exposição na Loja', commission: 'R$ 132,00 (60%)', date: '18/08/2026', image: 'https://images.unsplash.com/photo-1544441893-675973e31985?auto=format&fit=crop&w=800&q=80' },
  { id: 'cs-2', title: 'Bolsa Couro Legítimo Vintage', brand: 'Arezzo', price: 180.00, status: 'Vendida ✨', commission: 'R$ 108,00 (60%)', date: '10/08/2026', image: 'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=800&q=80' },
  { id: 'cs-3', title: 'Vestido Seda Estampada', brand: 'Farm', price: 195.00, status: 'Em Avaliação Curatorial', commission: 'Aguardando', date: '21/08/2026', image: 'https://images.unsplash.com/photo-1572804013309-59a88b7e92f1?auto=format&fit=crop&w=800&q=80' }
];

const sampleCustomerOrders = [
  {
    id: 'EB-9842',
    date: '20/08/2026',
    status: 'Em Higienização & Embalagem Sustentável 🌿',
    statusColor: '#D97706',
    total: 199.80,
    paymentMethod: 'PIX (5% OFF Aplicado)',
    trackingCode: 'BR849204918SP',
    isPending: false,
    isCancelled: false,
    items: [
      { title: 'Blusa Cetim Bege', brand: 'Baje', price: 50.00, size: '40', image: 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=800&q=80' },
      { title: 'Vestido Floral Vintage', brand: 'Eloíse', price: 149.80, size: 'P', image: 'https://images.unsplash.com/photo-1572804013309-59a88b7e92f1?auto=format&fit=crop&w=800&q=80' }
    ]
  }
];

function getAllCustomerOrders() {
  const localOrders = JSON.parse(localStorage.getItem('estilobazar_orders') || '[]');
  const formattedLocal = localOrders.map(ord => {
    const statusLower = (ord.status || '').toLowerCase();
    const isCancelRequested = statusLower.includes('solicitado') || statusLower.includes('solicitada');
    const isCancelled = !isCancelRequested && (statusLower.includes('cancelado') || statusLower.includes('estorno concluído') || statusLower.includes('convertido em crédito'));
    const isApproved = !isCancelled && !isCancelRequested && (statusLower.includes('aprovado') || (ord.step && ord.step >= 2));
    const isPending = !isApproved && !isCancelled && !isCancelRequested && (statusLower.includes('pendente') || statusLower.includes('aguardando'));
    
    let statusColor = ord.statusColor || '#D97706';
    if (isCancelRequested) statusColor = '#D97706';
    else if (isCancelled) statusColor = '#EF4444';
    else if (isApproved) statusColor = '#10B981';
    else if (isPending) statusColor = '#F59E0B';

    return {
      id: ord.id,
      paymentId: ord.paymentId || null,
      date: ord.date || new Date().toLocaleDateString('pt-BR'),
      status: ord.status || (isApproved ? 'Pagamento Aprovado' : 'Aguardando Pagamento PIX'),
      statusColor: statusColor,
      isPending: isPending,
      isCancelled: isCancelled,
      isCancelRequested: isCancelRequested,
      step: ord.step || (isApproved ? 2 : 1),
      total: ord.total || 0,
      paymentMethod: ord.paymentMethod === 'pix' ? 'PIX (5% OFF Aplicado)' : (ord.paymentMethod || 'Cartão de Crédito'),
      trackingCode: ord.trackingCode || null,
      items: ord.items || []
    };
  });

  return [...formattedLocal, ...sampleCustomerOrders];
}

export function renderCustomerAccount() {
  const customer = getCustomerUser();

  // Se não estiver logado, exibe tela elegante de Acesso do Cliente (Login / Cadastro)
  if (!customer) {
    return renderAuthView();
  }

  // Se estiver logado, exibe a Área do Cliente Completa
  return renderAccountDashboard(customer);
}

function renderAuthView() {
  return `
    <section class="customer-auth-section container" style="padding: 3rem 1.5rem; max-width: 900px; margin: 0 auto;">
      <div class="glass-panel" style="padding: 2.5rem; border-radius: var(--radius-lg); border: var(--glass-border); box-shadow: var(--shadow-lg);">
        
        <div style="text-align: center; margin-bottom: 2rem;">
          <span class="badge-curated" style="margin-bottom: 0.5rem;">Área do Cliente EstiloBazar</span>
          <h2 class="title-section" style="font-size: 2rem;">Acesse Sua Conta & Consignações</h2>
          <p style="font-size: 0.9rem; color: var(--c-text-muted); max-width: 550px; margin: 0.5rem auto 0;">
            Acompanhe seus pedidos, rastreie entregas e gerencie o saldo das suas peças consignadas à venda.
          </p>
        </div>

        <!-- Abas Login / Cadastro -->
        <div style="display: flex; gap: 1rem; border-bottom: 2px solid rgba(196, 230, 197, 0.4); margin-bottom: 2rem;">
          <button id="tab-login-btn" style="flex: 1; padding: 0.8rem; font-weight: 700; font-size: 0.95rem; background: none; border: none; cursor: pointer; border-bottom: 3px solid ${isAuthModeLogin ? 'var(--c-pink-dark)' : 'transparent'}; color: ${isAuthModeLogin ? 'var(--c-text-main)' : 'var(--c-text-muted)'};">
            🔑 Já Tenho Conta (Entrar)
          </button>
          <button id="tab-register-btn" style="flex: 1; padding: 0.8rem; font-weight: 700; font-size: 0.95rem; background: none; border: none; cursor: pointer; border-bottom: 3px solid ${!isAuthModeLogin ? 'var(--c-pink-dark)' : 'transparent'}; color: ${!isAuthModeLogin ? 'var(--c-text-main)' : 'var(--c-text-muted)'};">
            ✨ Criar Minha Conta VIP
          </button>
        </div>

        ${isAuthModeLogin ? `
          <!-- Formulário de Login -->
          <form id="customer-login-form" style="max-width: 480px; margin: 0 auto;">
            <div style="margin-bottom: 1.2rem;">
              <label style="display: block; font-size: 0.82rem; font-weight: 700; margin-bottom: 0.4rem;">E-mail Cadastrado *</label>
              <input type="email" id="c-login-email" class="search-input" style="width: 100%;" required placeholder="seuemail@dominio.com.br" />
            </div>

            <div style="margin-bottom: 1.5rem;">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.4rem;">
                <label style="font-size: 0.82rem; font-weight: 700;">Sua Senha *</label>
                <button type="button" id="forgot-password-link" style="background: none; border: none; padding: 0; font-size: 0.78rem; color: var(--c-pink-dark); text-decoration: underline; cursor: pointer; font-weight: 600;">Esqueceu a senha?</button>
              </div>
              <input type="password" id="c-login-password" class="search-input" style="width: 100%;" required placeholder="••••••••" />
            </div>

            <button type="submit" class="btn btn-primary" style="width: 100%; padding: 0.85rem; font-size: 1rem;">
              🔑 Entrar na Minha Conta
            </button>
          </form>
        ` : `
          <!-- Formulário de Cadastro -->
          <form id="customer-register-form" style="max-width: 580px; margin: 0 auto;">
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-bottom: 1.2rem;">
              <div style="grid-column: 1 / -1;">
                <label style="display: block; font-size: 0.82rem; font-weight: 700; margin-bottom: 0.4rem;">Nome Completo *</label>
                <input type="text" id="c-reg-name" class="search-input" style="width: 100%;" required placeholder="Maria da Silva" />
              </div>

              <div>
                <label style="display: block; font-size: 0.82rem; font-weight: 700; margin-bottom: 0.4rem;">E-mail *</label>
                <input type="email" id="c-reg-email" class="search-input" style="width: 100%;" required placeholder="seuemail@dominio.com.br" />
              </div>

              <div>
                <label style="display: block; font-size: 0.82rem; font-weight: 700; margin-bottom: 0.4rem;">WhatsApp / Telefone *</label>
                <input type="tel" id="c-reg-phone" class="search-input" style="width: 100%;" required placeholder="(11) 99999-8888" />
              </div>

              <div>
                <label style="display: block; font-size: 0.82rem; font-weight: 700; margin-bottom: 0.4rem;">CPF (para NFe e Saques) *</label>
                <input type="text" id="c-reg-cpf" class="search-input" style="width: 100%;" required placeholder="000.000.000-00" />
              </div>

              <div>
                <label style="display: block; font-size: 0.82rem; font-weight: 700; margin-bottom: 0.4rem;">Senha de Acesso *</label>
                <input type="password" id="c-reg-password" class="search-input" style="width: 100%;" required placeholder="Crie uma senha segura" />
              </div>
            </div>

            <div style="background: var(--c-mint-light); border: 1px solid var(--c-mint-dark); padding: 0.8rem 1rem; border-radius: var(--radius-md); margin-bottom: 1.5rem; font-size: 0.82rem; color: #2C302E;">
              🎉 <strong>Bônus VIP:</strong> Ao criar sua conta você ganha <strong>10% OFF no primeiro garimpo</strong> e acesso ao Portal do Consignador para vender suas peças!
            </div>

            <button type="submit" class="btn btn-primary" style="width: 100%; padding: 0.85rem; font-size: 1rem;">
              ✨ Criar Minha Conta VIP
            </button>
          </form>
        `}

      </div>
    </section>
  `;
}

function renderAccountDashboard(customer) {
  const favorites = getFavorites();

  return `
    <section class="customer-dashboard-section container" style="padding: 2.5rem 1.5rem;">
      
      <!-- Banner de Boas-Vindas -->
      <div class="glass-panel" style="padding: 1.8rem 2rem; margin-bottom: 2rem; border-radius: var(--radius-lg); display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 1.2rem; background: linear-gradient(135deg, var(--bg-surface) 0%, var(--c-pink-light) 100%);">
        <div style="display: flex; align-items: center; gap: 1.2rem;">
          <div style="width: 60px; height: 60px; border-radius: 50%; background: var(--c-pink-dark); color: #FFF; font-size: 1.5rem; font-weight: 700; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 12px rgba(228, 161, 161, 0.4);">
            ${customer.name ? customer.name.charAt(0).toUpperCase() : 'C'}
          </div>
          <div>
            <div style="display: flex; align-items: center; gap: 0.6rem;">
              <h2 style="font-size: 1.5rem; font-family: var(--font-heading); margin: 0;">Olá, ${customer.name || 'Cliente'}!</h2>
              <span class="badge-curated" style="font-size: 0.72rem; padding: 0.15rem 0.6rem;">Membro VIP EstiloBazar 🌟</span>
            </div>
            <p style="font-size: 0.85rem; color: var(--c-text-muted); margin-top: 0.2rem;">
              E-mail: <strong>${customer.email}</strong> • WhatsApp: <strong>${customer.phone || 'Cadastrado'}</strong>
            </p>
          </div>
        </div>

        <button id="customer-logout-btn" class="btn btn-outline" style="font-size: 0.82rem; padding: 0.45rem 0.9rem; border-color: #E05252; color: #C62828;">
          🚪 Sair da Conta
        </button>
      </div>

      <!-- Abas de Navegação do Cliente -->
      <div style="display: flex; gap: 0.8rem; overflow-x: auto; padding-bottom: 0.5rem; margin-bottom: 2rem; border-bottom: 2px solid rgba(196, 230, 197, 0.4);">
        <button class="account-nav-tab ${activeAccountTab === 'pedidos' ? 'active' : ''}" data-tab="pedidos" style="padding: 0.75rem 1.4rem; font-weight: 700; font-size: 0.9rem; border: none; background: ${activeAccountTab === 'pedidos' ? 'var(--c-pink-dark)' : 'var(--bg-surface)'}; color: ${activeAccountTab === 'pedidos' ? '#FFF' : 'var(--c-text-main)'}; border-radius: var(--radius-md) var(--radius-md) 0 0; cursor: pointer; transition: all 0.2s;">
          📦 Meus Pedidos (${sampleCustomerOrders.length})
        </button>

        <button class="account-nav-tab ${activeAccountTab === 'consignacao' ? 'active' : ''}" data-tab="consignacao" style="padding: 0.75rem 1.4rem; font-weight: 700; font-size: 0.9rem; border: none; background: ${activeAccountTab === 'consignacao' ? 'var(--c-pink-dark)' : 'var(--bg-surface)'}; color: ${activeAccountTab === 'consignacao' ? '#FFF' : 'var(--c-text-main)'}; border-radius: var(--radius-md) var(--radius-md) 0 0; cursor: pointer; transition: all 0.2s;">
          🏷️ Peças à Venda / Consignação (${sampleConsignmentItems.length})
        </button>

        <button class="account-nav-tab ${activeAccountTab === 'favoritos' ? 'active' : ''}" data-tab="favoritos" style="padding: 0.75rem 1.4rem; font-weight: 700; font-size: 0.9rem; border: none; background: ${activeAccountTab === 'favoritos' ? 'var(--c-pink-dark)' : 'var(--bg-surface)'}; color: ${activeAccountTab === 'favoritos' ? '#FFF' : 'var(--c-text-main)'}; border-radius: var(--radius-md) var(--radius-md) 0 0; cursor: pointer; transition: all 0.2s;">
          ❤️ Favoritos (${favorites.length})
        </button>

        <button class="account-nav-tab ${activeAccountTab === 'dados' ? 'active' : ''}" data-tab="dados" style="padding: 0.75rem 1.4rem; font-weight: 700; font-size: 0.9rem; border: none; background: ${activeAccountTab === 'dados' ? 'var(--c-pink-dark)' : 'var(--bg-surface)'}; color: ${activeAccountTab === 'dados' ? '#FFF' : 'var(--c-text-main)'}; border-radius: var(--radius-md) var(--radius-md) 0 0; cursor: pointer; transition: all 0.2s;">
          👤 Meus Dados & Endereço
        </button>
      </div>

      <!-- Conteúdo da Aba Ativa -->
      <div id="account-tab-content">
        ${renderTabContent(customer)}
      </div>

    </section>
  `;
}

function renderTabContent(customer) {
  const favorites = getFavorites();
  const allOrders = getAllCustomerOrders();

  switch (activeAccountTab) {
    case 'pedidos':
      return `
        <div class="glass-panel" style="padding: 1.5rem; border-radius: var(--radius-lg);">
          <h3 style="font-size: 1.2rem; font-family: var(--font-heading); margin-bottom: 1.2rem;">Histórico de Compras (${allOrders.length})</h3>

          ${allOrders.length === 0 ? `
            <p style="text-align: center; color: var(--c-text-muted); padding: 2rem;">Você ainda não possui pedidos realizados.</p>
          ` : allOrders.map(order => `
            <div style="border: 1px solid ${order.isPending ? '#F59E0B' : 'var(--c-mint)'}; border-radius: var(--radius-md); padding: 1.2rem; margin-bottom: 1.2rem; background: ${order.isPending ? '#FFFBEB' : 'var(--bg-base)'};">
              <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 0.8rem; border-bottom: 1px dashed var(--c-mint); padding-bottom: 0.6rem;">
                <div>
                  <strong style="font-size: 1.05rem;">Pedido #${order.id}</strong>
                  <span style="font-size: 0.82rem; color: var(--c-text-muted); margin-left: 0.8rem;">Data: ${order.date}</span>
                </div>
                <span style="background: ${order.statusColor}; color: #FFF; font-size: 0.78rem; font-weight: 700; padding: 0.25rem 0.75rem; border-radius: var(--radius-full);">
                  ${order.status}
                </span>
              </div>

              ${order.isPending ? `
                <!-- Alerta de Pagamento Pendente -->
                <div style="background: #FEF3C7; border: 1px solid #F59E0B; border-radius: var(--radius-sm); padding: 0.75rem 1rem; margin-bottom: 1rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem;">
                  <div style="font-size: 0.85rem; color: #92400E; font-weight: 600;">
                    ⏳ Aguardando pagamento via PIX. Pague para garantir suas peças garimpadas!
                  </div>
                  <div style="display: flex; gap: 0.4rem; flex-wrap: wrap;">
                    <button class="btn btn-primary btn-pay-pix-action" data-id="${order.id}" style="font-size: 0.78rem; padding: 0.35rem 0.75rem; background: #D97706; border: none;">
                      📲 Ver QR Code PIX
                    </button>
                    <button class="btn btn-outline btn-change-payment-action" data-id="${order.id}" style="font-size: 0.78rem; padding: 0.35rem 0.75rem; background: #FFFFFF; color: #1E40AF; border-color: #93C5FD; font-weight: 700;">
                      💳 Mudar Forma de Pagamento
                    </button>
                    <button class="btn btn-outline btn-confirm-pix-action" data-id="${order.id}" style="font-size: 0.78rem; padding: 0.35rem 0.75rem; background: #DCFCE7; color: #15803D; border-color: #8EC490; font-weight: 700;">
                      ✅ Já Paguei (Verificar)
                    </button>
                  </div>
                </div>
              ` : ''}

              <div style="display: flex; gap: 1rem; flex-direction: column; margin-bottom: 1rem;">
                ${order.items.map(item => `
                  <div style="display: flex; align-items: center; gap: 1rem;">
                    <img src="${item.image}" alt="${item.title}" style="width: 50px; height: 65px; object-fit: cover; border-radius: var(--radius-sm);" />
                    <div>
                      <div style="font-weight: 700; font-size: 0.92rem;">${item.title}</div>
                      <div style="font-size: 0.8rem; color: var(--c-text-muted);">Marca: ${item.brand || 'Brechó'} • Tam: ${item.size || 'Único'}</div>
                      <div style="font-size: 0.85rem; font-weight: 700; color: var(--c-text-main);">R$ ${(item.price || 0).toFixed(2).replace('.', ',')}</div>
                    </div>
                  </div>
                `).join('')}
              </div>

              <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.8rem; background: #FFF; padding: 0.8rem 1rem; border-radius: var(--radius-sm);">
                <div>
                  <span style="font-size: 0.82rem; color: var(--c-text-muted);">Pagamento: <strong>${order.paymentMethod}</strong></span>
                  ${order.trackingCode ? `
                    <div style="font-size: 0.82rem; color: var(--c-text-muted); margin-top: 0.2rem;">
                      Rastreio Correios: <strong style="color: var(--c-pink-dark);">${order.trackingCode}</strong>
                      <a href="https://rastreamento.correios.com.br/app/index.php?codigo=${order.trackingCode}" target="_blank" class="btn btn-outline" style="font-size: 0.72rem; padding: 0.15rem 0.5rem; margin-left: 0.4rem; text-decoration: none; display: inline-flex; align-items: center; gap: 0.2rem;">
                        🔗 Rastrear nos Correios
                      </a>
                    </div>
                  ` : `
                    <div style="font-size: 0.82rem; color: var(--c-text-muted); margin-top: 0.2rem;">
                      Rastreio Correios: <span style="color: #D97706; font-weight: 600;">⏳ Aguardando Postagem (Até 24h úteis)</span>
                    </div>
                  `}
                </div>
                <div style="display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap;">
                  <span style="font-size: 1.1rem; font-weight: 700; margin-right: 0.5rem;">Total: R$ ${order.total.toFixed(2).replace('.', ',')}</span>
                  
                  ${!order.isCancelled && !order.isCancelRequested ? `
                    ${(order.step >= 3 || order.trackingCode) ? `
                      <button class="btn btn-outline btn-return-order-action" data-id="${order.id}" style="font-size: 0.78rem; padding: 0.35rem 0.75rem; color: #D97706; border-color: #FCD34D;">
                        🔄 Solicitar Devolução (CDC 7 dias)
                      </button>
                    ` : order.isPending ? `
                      <button class="btn btn-outline btn-cancel-unpaid-action" data-id="${order.id}" style="font-size: 0.78rem; padding: 0.35rem 0.75rem; color: #6B7280; border-color: #D1D5DB;">
                        ❌ Cancelar Pedido Pendente
                      </button>
                    ` : `
                      <button class="btn btn-outline btn-cancel-order-action" data-id="${order.id}" style="font-size: 0.78rem; padding: 0.35rem 0.75rem; color: #DC2626; border-color: #FCA5A5;">
                        ❌ Solicitar Cancelamento
                      </button>
                    `}
                  ` : ''}

                  <button class="btn btn-outline btn-track-order-action" data-id="${order.id}" style="font-size: 0.78rem; padding: 0.35rem 0.75rem;">
                    🚚 Rastrear
                  </button>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      `;

    case 'consignacao':
      return `
        <div class="glass-panel" style="padding: 1.5rem; border-radius: var(--radius-lg);">
          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.2rem;">
            <div>
              <h3 style="font-size: 1.2rem; font-family: var(--font-heading); margin: 0;">Portal do Consignador / Suas Peças à Venda</h3>
              <p style="font-size: 0.82rem; color: var(--c-text-muted); margin-top: 0.2rem;">Inspirado no modelo de repasse do Brechó Capricho à Toa (60% da venda é seu via PIX).</p>
            </div>

            <div style="background: var(--c-mint-light); border: 1px solid var(--c-mint-dark); padding: 0.6rem 1.2rem; border-radius: var(--radius-md); text-align: right;">
              <span style="font-size: 0.78rem; color: var(--c-text-muted); display: block;">Saldo Disponível para Saque:</span>
              <strong style="font-size: 1.2rem; color: var(--c-text-main);">R$ 108,00</strong>
              <button id="btn-request-payout" class="btn btn-primary" style="margin-top: 0.4rem; font-size: 0.78rem; padding: 0.3rem 0.7rem; width: 100%;">
                💰 Solicitar Saque via PIX
              </button>
            </div>
          </div>

          <div style="overflow-x: auto;">
            <table style="width: 100%; border-collapse: collapse; font-size: 0.88rem;">
              <thead>
                <tr style="border-bottom: 2px solid var(--c-mint); text-align: left;">
                  <th style="padding: 0.7rem;">Peça</th>
                  <th style="padding: 0.7rem;">Marca</th>
                  <th style="padding: 0.7rem;">Preço de Venda</th>
                  <th style="padding: 0.7rem;">Sua Comissão</th>
                  <th style="padding: 0.7rem;">Status</th>
                </tr>
              </thead>
              <tbody>
                ${sampleConsignmentItems.map(item => `
                  <tr style="border-bottom: 1px solid rgba(196, 230, 197, 0.4);">
                    <td style="padding: 0.7rem; display: flex; align-items: center; gap: 0.8rem;">
                      <img src="${item.image}" alt="${item.title}" style="width: 40px; height: 50px; object-fit: cover; border-radius: var(--radius-sm);" />
                      <span style="font-weight: 600;">${item.title}</span>
                    </td>
                    <td style="padding: 0.7rem; color: var(--c-text-muted);">${item.brand}</td>
                    <td style="padding: 0.7rem; font-weight: 700;">R$ ${item.price.toFixed(2).replace('.', ',')}</td>
                    <td style="padding: 0.7rem; color: var(--c-text-main); font-weight: 700;">${item.commission}</td>
                    <td style="padding: 0.7rem;">
                      <span class="badge-curated" style="font-size: 0.75rem; padding: 0.2rem 0.6rem;">${item.status}</span>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;

    case 'favoritos':
      return `
        <div class="glass-panel" style="padding: 1.5rem; border-radius: var(--radius-lg);">
          <h3 style="font-size: 1.2rem; font-family: var(--font-heading); margin-bottom: 1.2rem;">Sua Lista de Desejos</h3>

          ${favorites.length === 0 ? `
            <p style="text-align: center; color: var(--c-text-muted); padding: 2rem;">Você ainda não salvou nenhum garimpo nos favoritos.</p>
          ` : `
            <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 1.2rem;">
              ${favorites.map(item => `
                <div style="border: 1px solid var(--c-mint); border-radius: var(--radius-md); overflow: hidden; background: #FFF; padding: 0.8rem;">
                  <img src="${item.image}" alt="${item.title}" style="width: 100%; height: 200px; object-fit: cover; border-radius: var(--radius-sm); margin-bottom: 0.6rem;" />
                  <div style="font-weight: 700; font-size: 0.9rem; margin-bottom: 0.3rem;">${item.title}</div>
                  <div style="font-size: 0.8rem; color: var(--c-text-muted); margin-bottom: 0.5rem;">Tam: ${item.size} • ${item.brand}</div>
                  <div style="font-size: 1.1rem; font-weight: 700; color: var(--c-text-main); margin-bottom: 0.6rem;">R$ ${item.price.toFixed(2).replace('.', ',')}</div>
                  <button class="btn btn-primary btn-fav-to-cart" data-id="${item.id}" style="width: 100%; font-size: 0.82rem; padding: 0.45rem;">
                    🛒 Adicionar ao Carrinho
                  </button>
                </div>
              `).join('')}
            </div>
          `}
        </div>
      `;

    case 'dados':
      return `
        <div class="glass-panel" style="padding: 1.5rem; border-radius: var(--radius-lg); max-width: 650px;">
          <h3 style="font-size: 1.2rem; font-family: var(--font-heading); margin-bottom: 1.2rem;">Seus Dados Cadastrais & Endereço</h3>

          <form id="customer-profile-form">
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-bottom: 1.2rem;">
              <div style="grid-column: 1 / -1;">
                <label style="display: block; font-size: 0.82rem; font-weight: 700; margin-bottom: 0.3rem;">Nome Completo</label>
                <input type="text" id="prof-name" class="search-input" style="width: 100%;" value="${customer.name || ''}" required />
              </div>

              <div>
                <label style="display: block; font-size: 0.82rem; font-weight: 700; margin-bottom: 0.3rem;">E-mail</label>
                <input type="email" id="prof-email" class="search-input" style="width: 100%;" value="${customer.email || ''}" required readonly />
              </div>

              <div>
                <label style="display: block; font-size: 0.82rem; font-weight: 700; margin-bottom: 0.3rem;">WhatsApp</label>
                <input type="tel" id="prof-phone" class="search-input" style="width: 100%;" value="${customer.phone || ''}" required />
              </div>

              <div>
                <label style="display: block; font-size: 0.82rem; font-weight: 700; margin-bottom: 0.3rem;">CPF</label>
                <input type="text" id="prof-cpf" class="search-input" style="width: 100%;" value="${customer.cpf || ''}" placeholder="000.000.000-00" />
              </div>

              <div>
                <label style="display: block; font-size: 0.82rem; font-weight: 700; margin-bottom: 0.3rem;">CEP de Entrega</label>
                <input type="text" id="prof-cep" class="search-input" style="width: 100%;" value="${customer.cep || ''}" placeholder="00000-000" />
              </div>

              <div style="grid-column: 1 / -1;">
                <label style="display: block; font-size: 0.82rem; font-weight: 700; margin-bottom: 0.3rem;">Endereço Completo</label>
                <input type="text" id="prof-address" class="search-input" style="width: 100%;" value="${customer.address || ''}" placeholder="Rua, Número, Bairro, Cidade - UF" />
              </div>
            </div>

            <button type="submit" class="btn btn-primary" style="padding: 0.7rem 1.4rem; font-size: 0.9rem;">
              💾 Atualizar Meus Dados
            </button>
          </form>
        </div>

        <!-- Segurança & Alteração de Senha (com reautenticação obrigatória) -->
        <div class="glass-panel" style="padding: 1.5rem; border-radius: var(--radius-lg); max-width: 650px; margin-top: 1.5rem;">
          <h3 style="font-size: 1.15rem; font-family: var(--font-heading); margin-bottom: 0.3rem;">🔐 Segurança &amp; Alteração de Senha</h3>
          <p style="font-size: 0.82rem; color: var(--c-text-muted); margin-bottom: 1.2rem;">
            Para sua proteção, exigimos a confirmação da senha atual antes de definir uma nova senha forte.
          </p>

          <form id="customer-change-password-form">
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-bottom: 1rem;">
              <div style="grid-column: 1 / -1;">
                <label style="display: block; font-size: 0.82rem; font-weight: 700; margin-bottom: 0.3rem;">Senha Atual *</label>
                <input type="password" id="pwd-current" class="search-input" style="width: 100%;" required autocomplete="current-password" placeholder="Digite sua senha atual" />
              </div>

              <div>
                <label style="display: block; font-size: 0.82rem; font-weight: 700; margin-bottom: 0.3rem;">Nova Senha *</label>
                <input type="password" id="pwd-new" class="search-input" style="width: 100%;" required autocomplete="new-password" placeholder="Mín. 8 chars (A-Z, a-z, 0-9)" />
              </div>

              <div>
                <label style="display: block; font-size: 0.82rem; font-weight: 700; margin-bottom: 0.3rem;">Confirmar Nova Senha *</label>
                <input type="password" id="pwd-confirm" class="search-input" style="width: 100%;" required autocomplete="new-password" placeholder="Repita a nova senha" />
              </div>
            </div>

            <div style="height: 5px; background: #E5E7EB; border-radius: 99px; margin-bottom: 0.35rem; overflow: hidden;">
              <div id="pwd-strength-bar" style="height: 100%; width: 0%; transition: all 0.2s;"></div>
            </div>
            <div id="pwd-strength-text" style="font-size: 0.76rem; font-weight: 700; margin-bottom: 0.8rem; color: var(--c-text-muted);"></div>

            <div id="pwd-change-error" style="display: none; background: #FEF2F2; border: 1px solid #FCA5A5; color: #B91C1C; padding: 0.6rem 0.8rem; border-radius: 10px; font-size: 0.82rem; margin-bottom: 0.9rem;"></div>
            <div id="pwd-change-success" style="display: none; background: #F0FDF4; border: 1px solid #86EFAC; color: #15803D; padding: 0.6rem 0.8rem; border-radius: 10px; font-size: 0.82rem; margin-bottom: 0.9rem;"></div>

            <button type="submit" id="pwd-change-submit" class="btn btn-outline" style="padding: 0.65rem 1.3rem; font-size: 0.88rem; border-color: var(--c-pink-dark); color: var(--c-pink-dark); font-weight: 700;">
              🛡️ Alterar Minha Senha
            </button>
          </form>
        </div>
      `;
  }
}

export function setupCustomerAccountListeners(onAuthSuccess) {
  // Alternar abas Login / Cadastro
  const loginTabBtn = document.getElementById('tab-login-btn');
  const regTabBtn = document.getElementById('tab-register-btn');

  if (loginTabBtn && regTabBtn) {
    loginTabBtn.addEventListener('click', () => {
      isAuthModeLogin = true;
      const view = document.getElementById('main-content-view');
      if (view) view.innerHTML = renderCustomerAccount();
      setupCustomerAccountListeners(onAuthSuccess);
    });

    regTabBtn.addEventListener('click', () => {
      isAuthModeLogin = false;
      const view = document.getElementById('main-content-view');
      if (view) view.innerHTML = renderCustomerAccount();
      setupCustomerAccountListeners(onAuthSuccess);
    });
  }

  const refreshView = () => {
    const view = document.getElementById('main-content-view');
    if (view) {
      view.innerHTML = renderCustomerAccount();
      setupCustomerAccountListeners(onAuthSuccess);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (onAuthSuccess) onAuthSuccess();
  };

  // Sincroniza pedidos do Firestore quando o cliente abre a Área do Cliente
  const currentCustomer = getCustomerUser();
  if (currentCustomer && !ordersSyncedFromFirestore) {
    ordersSyncedFromFirestore = true;
    getCustomerOrdersFromFirestore().then(() => {
      const view = document.getElementById('main-content-view');
      if (view && window.location.hash.includes('minha-conta')) {
        view.innerHTML = renderCustomerAccount();
        setupCustomerAccountListeners(onAuthSuccess);
      }
    }).catch(() => {});
  }

  // Esqueceu a senha (Modal profissional de recuperação Firebase Auth)
  const forgotLink = document.getElementById('forgot-password-link');
  if (forgotLink) {
    forgotLink.addEventListener('click', (e) => {
      e.preventDefault();
      const prefilledEmail = document.getElementById('c-login-email')?.value.trim() || '';
      openForgotPasswordModal(prefilledEmail);
    });
  }

  // Submit Login (Firebase Auth + Firestore)
  const loginForm = document.getElementById('customer-login-form');
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('c-login-email').value.trim();
      const password = document.getElementById('c-login-password').value;
      const btn = loginForm.querySelector('button[type="submit"]');
      if (btn) {
        btn.disabled = true;
        btn.textContent = '⏳ Entrando...';
      }

      const res = await loginCustomerAccount(email, password);
      if (res.success) {
        ordersSyncedFromFirestore = false;
        await getCustomerOrdersFromFirestore();
        ordersSyncedFromFirestore = true;
        refreshView();
      } else {
        alert(`⚠️ ${res.error}`);
        if (btn) {
          btn.disabled = false;
          btn.textContent = '🔑 Entrar na Minha Conta';
        }
      }
    });
  }

  // Submit Cadastro (Firebase Auth + Firestore)
  const regForm = document.getElementById('customer-register-form');
  if (regForm) {
    regForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = regForm.querySelector('button[type="submit"]');
      if (btn) {
        btn.disabled = true;
        btn.textContent = '⏳ Criando conta...';
      }

      const res = await registerCustomerAccount({
        name: document.getElementById('c-reg-name').value.trim(),
        email: document.getElementById('c-reg-email').value.trim(),
        phone: document.getElementById('c-reg-phone').value.trim(),
        cpf: document.getElementById('c-reg-cpf').value.trim(),
        password: document.getElementById('c-reg-password').value
      });

      if (res.success) {
        ordersSyncedFromFirestore = true;
        alert('🎉 Conta VIP criada com sucesso! Seus pedidos ficarão salvos na sua conta.');
        refreshView();
      } else {
        alert(`⚠️ ${res.error}`);
        if (btn) {
          btn.disabled = false;
          btn.textContent = '✨ Criar Minha Conta VIP';
        }
      }
    });
  }

  // Logout (Firebase Auth)
  const logoutBtn = document.getElementById('customer-logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      ordersSyncedFromFirestore = false;
      await logoutCustomerAccount();
      refreshView();
    });
  }

  // Navegação por Abas da Área do Cliente
  document.querySelectorAll('.account-nav-tab').forEach(tabBtn => {
    tabBtn.addEventListener('click', () => {
      activeAccountTab = tabBtn.getAttribute('data-tab');
      const view = document.getElementById('main-content-view');
      if (view) view.innerHTML = renderCustomerAccount();
      setupCustomerAccountListeners(onAuthSuccess);
    });
  });

  // Ação de Rastreio nos Pedidos
  document.querySelectorAll('.btn-track-order-action').forEach(btn => {
    btn.addEventListener('click', () => {
      openOrdersModal();
    });
  });

  // Ação de Cancelar PIX Pendente (Anula cobrança no Mercado Pago + grava no Firestore, sem saldo/reembolso)
  document.querySelectorAll('.btn-cancel-unpaid-action').forEach(btn => {
    btn.addEventListener('click', async () => {
      const orderId = btn.getAttribute('data-id');
      if (confirm(`Deseja cancelar a reserva do Pedido #${orderId}?\n\nComo o PIX ainda não foi pago, a cobrança será anulada e a peça liberada para a loja. Nenhum valor de saldo ou reembolso será emitido.`)) {
        btn.disabled = true;
        btn.textContent = '⏳ Cancelando...';

        try {
          const orders = JSON.parse(localStorage.getItem('estilobazar_orders') || '[]');
          const target = orders.find(o => String(o.id) === String(orderId));
          if (target && target.paymentId) {
            await cancelPixPayment(target.paymentId);
          }
        } catch (e) { console.error(e); }

        await updateOrderInFirestore(orderId, {
          status: 'Cancelado pelo Cliente',
          statusColor: '#9CA3AF'
        });

        alert(`✅ Pedido #${orderId} cancelado com sucesso! A cobrança PIX pendente foi anulada.`);
        refreshView();
      }
    });
  });

  // Ação de Solicitar Devolução de Pedido Enviado / Entregue (Logística Reversa CDC 7 dias -> Firestore)
  document.querySelectorAll('.btn-return-order-action').forEach(btn => {
    btn.addEventListener('click', async () => {
      const orderId = btn.getAttribute('data-id');
      if (!confirm(`Deseja abrir uma solicitação de devolução (Art. 49 CDC - 7 dias) para o Pedido #${orderId}?`)) return;
      btn.disabled = true;
      btn.textContent = '⏳ Registrando...';

      await updateOrderInFirestore(orderId, {
        status: 'Devolução Solicitada (CDC 7 dias — Aguardando Loja)',
        statusColor: '#D97706'
      });

      alert(`📦 Solicitação de Devolução Registrada! (Pedido #${orderId})\n\nNossa equipe recebeu seu pedido de devolução (Art. 49 do CDC). Assim que a peça retornar e passar pela conferência no painel da loja, o estorno será liberado.`);
      refreshView();
    });
  });

  // Ação de Cancelamento de Pedido Pago Antes do Envio (Modal com opção de +10% Bônus ou Análise Admin)
  document.querySelectorAll('.btn-cancel-order-action').forEach(btn => {
    btn.addEventListener('click', () => {
      const orderId = btn.getAttribute('data-id');
      const allOrders = getAllCustomerOrders();
      const targetOrder = allOrders.find(o => String(o.id) === String(orderId)) || {};
      const orderTotal = targetOrder.total || 100;

      openCancelRetentionModal(orderId, orderTotal, refreshView);
    });
  });

  // Ação de Verificar PIX em Tempo Real no Gateway (Cliente)
  document.querySelectorAll('.btn-confirm-pix-action').forEach(btn => {
    btn.addEventListener('click', async () => {
      const orderId = btn.getAttribute('data-id');
      const originalText = btn.textContent;
      btn.disabled = true;
      btn.textContent = '⏳ Verificando no banco...';

      try {
        const orders = JSON.parse(localStorage.getItem('estilobazar_orders') || '[]');
        const idx = orders.findIndex(o => String(o.id) === String(orderId));
        const paymentId = idx !== -1 ? orders[idx].paymentId : null;

        const statusRes = await checkPaymentStatus(paymentId);
        if (statusRes && (statusRes.status === 'approved' || statusRes.status === 'paid')) {
          await updateOrderInFirestore(orderId, {
            status: 'Pagamento Aprovado',
            step: 2
          });
          alert(`✅ Pagamento do Pedido #${orderId} confirmado pelo banco com sucesso!\n\nO status foi atualizado para "Pagamento Aprovado" e as peças entraram na fila de higienização e embalagem.`);
          refreshView();
          return;
        }

        alert('⏳ Pagamento ainda não identificado pelo banco. Se você acabou de transferir, aguarde alguns instantes e clique novamente.');
      } catch (e) {
        console.error(e);
        alert('⚠️ Não foi possível consultar o status do pagamento agora. Tente novamente em instantes.');
      } finally {
        btn.disabled = false;
        btn.textContent = originalText;
      }
    });
  });

  // Ação de Ver QR Code PIX Pendente (abre modal real com QR Code + polling automático)
  document.querySelectorAll('.btn-pay-pix-action').forEach(btn => {
    btn.addEventListener('click', () => {
      const orderId = btn.getAttribute('data-id');
      const targetOrder = getAllCustomerOrders().find(o => String(o.id) === String(orderId));
      if (targetOrder) {
        openPendingOrderPaymentModal(targetOrder, 'pix', refreshView);
      }
    });
  });

  // Ação de Mudar Forma de Pagamento em Pedido Pendente
  document.querySelectorAll('.btn-change-payment-action').forEach(btn => {
    btn.addEventListener('click', () => {
      const orderId = btn.getAttribute('data-id');
      const targetOrder = getAllCustomerOrders().find(o => String(o.id) === String(orderId));
      if (targetOrder) {
        openPendingOrderPaymentModal(targetOrder, 'card', refreshView);
      }
    });
  });

  // Solicitar Saque PIX na Consignação
  const payoutBtn = document.getElementById('btn-request-payout');
  if (payoutBtn) {
    payoutBtn.addEventListener('click', () => {
      alert('✅ Solicitação de Saque de R$ 108,00 recebida com sucesso! O valor será transferido para sua chave PIX vinculada em até 24h úteis.');
    });
  }

  // Salvar Dados do Perfil (Firestore + cache)
  const profileForm = document.getElementById('customer-profile-form');
  if (profileForm) {
    profileForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const updated = {
        name: document.getElementById('prof-name').value.trim(),
        phone: document.getElementById('prof-phone').value.trim(),
        cpf: document.getElementById('prof-cpf').value.trim(),
        cep: document.getElementById('prof-cep').value.trim(),
        address: document.getElementById('prof-address').value.trim()
      };
      await updateCustomerProfile(updated);
      alert('✅ Seus dados cadastrais foram atualizados com sucesso!');
    });
  }

  // Alterar Senha com Reautenticação na aba Meus Dados
  const pwdForm = document.getElementById('customer-change-password-form');
  if (pwdForm) {
    const newPwdInput = document.getElementById('pwd-new');
    const bar = document.getElementById('pwd-strength-bar');
    const txt = document.getElementById('pwd-strength-text');

    newPwdInput?.addEventListener('input', () => {
      const s = evaluatePasswordStrength(newPwdInput.value);
      if (bar) {
        bar.style.width = `${(s.score / 4) * 100}%`;
        bar.style.background = s.color;
      }
      if (txt) {
        txt.textContent = newPwdInput.value
          ? `Força da senha: ${s.label} (use mín. 8 caracteres, maiúscula, minúscula e número)`
          : '';
        txt.style.color = s.color;
      }
    });

    pwdForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('pwd-change-error');
      const okEl = document.getElementById('pwd-change-success');
      const btn = document.getElementById('pwd-change-submit');
      if (errEl) errEl.style.display = 'none';
      if (okEl) okEl.style.display = 'none';

      const currentPass = document.getElementById('pwd-current').value;
      const newPass = document.getElementById('pwd-new').value;
      const confirmPass = document.getElementById('pwd-confirm').value;

      if (newPass !== confirmPass) {
        if (errEl) {
          errEl.textContent = 'A confirmação da nova senha não coincide.';
          errEl.style.display = 'block';
        }
        return;
      }

      if (btn) {
        btn.disabled = true;
        btn.textContent = '⏳ Validando e atualizando...';
      }

      const res = await changeCustomerPassword(currentPass, newPass);
      if (res.success) {
        pwdForm.reset();
        if (bar) bar.style.width = '0%';
        if (txt) txt.textContent = '';
        if (okEl) {
          okEl.textContent = '✅ Senha alterada com sucesso!';
          okEl.style.display = 'block';
        }
        showToast('🛡️ Sua senha foi atualizada com sucesso!');
      } else if (errEl) {
        errEl.textContent = res.error;
        errEl.style.display = 'block';
      }

      if (btn) {
        btn.disabled = false;
        btn.textContent = '🛡️ Alterar Minha Senha';
      }
    });
  }
}

/**
 * Modal Interativo de Cancelamento & Retenção de Clientes (Estilo Shopify / Farfetch)
 * Oferece Crédito em Conta com +10% Bônus ou Reembolso Integral (Art. 49 CDC)
 */
function openCancelRetentionModal(orderId, orderTotal, refreshCallback) {
  const existing = document.getElementById('cancel-retention-modal');
  if (existing) existing.remove();

  const bonusAmount = orderTotal * 0.10;
  const creditTotal = orderTotal + bonusAmount;

  const modal = document.createElement('div');
  modal.className = 'modal-overlay active';
  modal.id = 'cancel-retention-modal';
  modal.style.cssText = 'position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(44, 48, 46, 0.75); backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center; z-index: 10000; padding: 1rem;';

  modal.innerHTML = `
    <div class="modal-card" style="background: #FFFFFF !important; max-width: 560px; width: 100%; padding: 2.2rem; border-radius: 24px; text-align: center; box-shadow: 0 25px 60px rgba(0,0,0,0.4); border: 1px solid rgba(196, 230, 197, 0.9); position: relative; max-height: 90vh; overflow-y: auto;">
      <button class="modal-close" id="cancel-modal-close-btn" style="position: absolute; top: 18px; right: 22px; font-size: 1.8rem; background: none; border: none; cursor: pointer; color: var(--c-text-muted);">&times;</button>
      
      <div style="font-size: 3rem; margin-bottom: 0.4rem;">💌</div>
      <span class="badge-curated" style="background: #FDF0F0; color: #E4A1A1; font-weight: 700; font-size: 0.78rem; padding: 0.3rem 0.9rem; border-radius: 99px; display: inline-block; margin-bottom: 0.8rem; text-transform: uppercase; letter-spacing: 1px;">
        Garantia &amp; Atendimento EstiloBazar
      </span>
      
      <h3 style="font-family: var(--font-heading); font-size: 1.6rem; color: #2C302E; font-weight: 700; margin: 0 0 0.4rem 0;">
        Deseja cancelar o Pedido #${orderId}?
      </h3>
      <p style="font-size: 0.9rem; color: #5C6560; margin: 0 0 1.6rem 0;">
        Valor do Pedido: <strong style="color: #2C302E; font-size: 1rem;">R$ ${orderTotal.toFixed(2).replace('.', ',')}</strong>. Escolha como prefere prosseguir:
      </p>

      <!-- Opção 1: Crédito na Loja (+10% Bônus) -->
      <div style="background: linear-gradient(135deg, #F0F8F1 0%, #FFFFFF 100%); border: 2px solid #8EC490; border-radius: 16px; padding: 1.4rem; margin-bottom: 1.2rem; text-align: left; position: relative; box-shadow: 0 4px 15px rgba(142, 196, 144, 0.15);" id="option-credit-bonus">
        <span style="position: absolute; top: -12px; right: 16px; background: #8EC490; color: #FFFFFF; font-size: 0.72rem; font-weight: 800; padding: 0.25rem 0.75rem; border-radius: 99px; text-transform: uppercase; letter-spacing: 0.5px; box-shadow: 0 2px 6px rgba(142, 196, 144, 0.4);">
          ⭐ Recomendado (+10% Bônus)
        </span>
        <div style="font-weight: 700; font-size: 1.05rem; color: #2C302E; margin-bottom: 0.4rem;">
          🎁 Converter em Crédito na Loja (+10% de Bônus da Loja)
        </div>
        <div style="font-size: 1.35rem; font-weight: 800; color: #2E7D32; margin-bottom: 0.4rem;">
          Você recebe: R$ ${creditTotal.toFixed(2).replace('.', ',')} em Saldo
        </div>
        <p style="font-size: 0.83rem; color: #5C6560; margin: 0 0 1rem 0; line-height: 1.4;">
          O saldo é adicionado na sua conta imediatamente para garimpar qualquer outra peça do acervo sem esperar prazos bancários.
        </p>
        <button class="btn btn-primary" id="btn-accept-bonus-credit" style="width: 100%; padding: 0.85rem; font-size: 0.92rem; font-weight: 700; background: #8EC490; border: none; border-radius: 99px; color: #FFF; cursor: pointer; box-shadow: 0 4px 12px rgba(142, 196, 144, 0.35);">
          ✨ Quero Saldo com +10% Bônus (R$ ${creditTotal.toFixed(2).replace('.', ',')})
        </button>
      </div>

      <!-- Opção 2: Reembolso Integral (Art. 49 CDC) -->
      <div style="background: #FAF9F6; border: 1px solid #E5E7EB; border-radius: 16px; padding: 1.2rem; text-align: left;" id="option-full-refund">
        <div style="font-weight: 700; font-size: 0.95rem; color: #2C302E; margin-bottom: 0.3rem;">
          💳 Reembolso Integral via PIX / Cartão (Art. 49 CDC)
        </div>
        <p style="font-size: 0.8rem; color: #5C6560; margin-bottom: 0.9rem; line-height: 1.4;">
          O valor de R$ ${orderTotal.toFixed(2).replace('.', ',')} será estornado integralmente na mesma forma de pagamento utilizada.
        </p>
        <button class="btn btn-outline" id="btn-confirm-full-refund" style="width: 100%; padding: 0.7rem; font-size: 0.85rem; font-weight: 700; color: #DC2626; border: 1.5px solid #FCA5A5; border-radius: 99px; background: #FFF; cursor: pointer;">
          ❌ Confirmar Reembolso Integral (R$ ${orderTotal.toFixed(2).replace('.', ',')})
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  const closeBtn = modal.querySelector('#cancel-modal-close-btn');
  if (closeBtn) closeBtn.addEventListener('click', () => modal.remove());

  // Ação 1: Solicitar Conversão em Crédito (+10% Bônus) — Aguardando Aprovação do Admin no Firestore
  const bonusBtn = modal.querySelector('#btn-accept-bonus-credit');
  if (bonusBtn) {
    bonusBtn.addEventListener('click', async () => {
      bonusBtn.disabled = true;
      bonusBtn.textContent = '⏳ Registrando solicitação...';

      await updateOrderInFirestore(orderId, {
        status: 'Cancelamento Solicitado — Crédito (+10% Bônus)',
        statusColor: '#D97706'
      });

      alert(`📩 Solicitação registrada para o Pedido #${orderId}!\n\nNossa equipe vai conferir o pedido e liberar R$ ${creditTotal.toFixed(2).replace('.', ',')} em crédito na sua conta EstiloBazar assim que aprovar no painel.`);
      modal.remove();
      if (refreshCallback) refreshCallback();
    });
  }

  // Ação 2: Solicitar Reembolso Integral (Art. 49 CDC) — Aguardando Aprovação do Admin no Firestore
  const refundBtn = modal.querySelector('#btn-confirm-full-refund');
  if (refundBtn) {
    refundBtn.addEventListener('click', async () => {
      refundBtn.disabled = true;
      refundBtn.textContent = '⏳ Registrando solicitação...';

      await updateOrderInFirestore(orderId, {
        status: 'Cancelamento Solicitado — Reembolso Integral (Art. 49)',
        statusColor: '#D97706'
      });

      alert(`📩 Solicitação de reembolso registrada para o Pedido #${orderId}!\n\nNossa equipe foi notificada no painel da loja e processará o estorno de R$ ${orderTotal.toFixed(2).replace('.', ',')} na mesma forma de pagamento (PIX/Cartão) conforme o Art. 49 do CDC.`);
      modal.remove();
      if (refreshCallback) refreshCallback();
    });
  }
}

/**
 * Modal de Pagamento para Pedido Pendente em "Meus Pedidos":
 * - Exibe o QR Code PIX real (com polling automático em tempo real)
 * - Permite mudar a forma de pagamento (PIX, Cartão de Crédito ou Checkout Pro)
 */
function openPendingOrderPaymentModal(order, initialTab = 'pix', refreshCallback) {
  const existing = document.getElementById('pending-payment-modal');
  if (existing) existing.remove();

  const customer = getCustomerUser() || {};
  let activeTab = initialTab; // 'pix' | 'card' | 'mp_pro'
  let pixData = getPixCache(order.id);
  let pollInterval = null;

  // Calcula subtotal aproximado dos itens para manter 5% OFF no PIX e valor cheio no cartão
  const itemsSubtotal = (order.items || []).reduce((acc, it) => acc + Number(it.price || 0) * (it.quantity || 1), 0);
  const baseTotal = Number(order.total || itemsSubtotal || 1);
  const cardTotal = order.paymentMethod && order.paymentMethod.toLowerCase().includes('pix')
    ? Number((baseTotal / 0.95).toFixed(2))
    : baseTotal;

  const modal = document.createElement('div');
  modal.className = 'modal-overlay active';
  modal.id = 'pending-payment-modal';
  modal.style.cssText = 'position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(44, 48, 46, 0.75); backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center; z-index: 10000; padding: 1rem;';

  const closeAndCleanup = () => {
    if (pollInterval) {
      clearInterval(pollInterval);
      pollInterval = null;
    }
    modal.remove();
  };

  function startPixPolling(paymentId) {
    if (pollInterval) clearInterval(pollInterval);
    if (!paymentId || !/^\d+$/.test(String(paymentId))) return;

    pollInterval = setInterval(async () => {
      try {
        const res = await checkPaymentStatus(paymentId);
        if (res && (res.status === 'approved' || res.status === 'paid')) {
          clearInterval(pollInterval);
          pollInterval = null;
          await updateOrderInFirestore(order.id, {
            status: 'Pagamento Aprovado',
            statusColor: '#10B981',
            step: 2
          });
          showToast(`🎉 Pagamento do Pedido #${order.id} aprovado pelo banco em tempo real!`);
          closeAndCleanup();
          if (refreshCallback) refreshCallback();
        }
      } catch (_) {}
    }, 3000);
  }

  async function ensureRealPixQrCode() {
    if (pixData && pixData.qrCode && pixData.paymentId) {
      return pixData;
    }

    const pixContainer = modal.querySelector('#pending-pix-body');
    if (pixContainer) {
      pixContainer.innerHTML = `<div style="padding: 2rem; color: var(--c-text-muted);">⏳ Gerando QR Code PIX oficial no Mercado Pago...</div>`;
    }

    // Se havia um paymentId antigo pendente, cancela antes de gerar um novo
    if (order.paymentId && /^\d+$/.test(String(order.paymentId))) {
      await cancelPixPayment(order.paymentId).catch(() => {});
    }

    // Como createPixPayment aplica 5% de desconto no subtotal, enviamos subtotal = baseTotal / 0.95 para manter o valor exato do pedido
    const pixSubtotalForExactTotal = Number((baseTotal / 0.95).toFixed(2));
    const created = await createPixPayment({
      orderId: order.id,
      subtotal: pixSubtotalForExactTotal,
      shippingCost: 0,
      customerName: customer.name || 'Cliente EstiloBazar',
      customerEmail: customer.email || 'compras@estilobazar.com.br',
      customerCpf: customer.cpf || '23851493036'
    });

    if (created && created.success && created.qrCode) {
      pixData = created;
      savePixCache(order.id, created);
      await updateOrderInFirestore(order.id, {
        paymentMethod: 'pix',
        paymentId: String(created.paymentId),
        status: 'Aguardando Pagamento PIX'
      });
      return created;
    }

    if (pixContainer) {
      pixContainer.innerHTML = `
        <div style="padding: 1.5rem; color: #DC2626; background: #FEF2F2; border-radius: 12px; font-size: 0.88rem;">
          ⚠️ ${(created && created.error) || 'Não foi possível gerar o QR Code PIX agora. Tente novamente ou escolha outra forma de pagamento.'}
        </div>
      `;
    }
    return null;
  }

  function renderModal() {
    modal.innerHTML = `
      <div class="modal-card" style="background: #FFFFFF !important; max-width: 540px; width: 100%; padding: 2rem; border-radius: 24px; text-align: center; box-shadow: 0 25px 60px rgba(0,0,0,0.4); border: 1px solid rgba(196, 230, 197, 0.9); position: relative; max-height: 92vh; overflow-y: auto;">
        <button class="modal-close" id="pending-pay-close" style="position: absolute; top: 16px; right: 20px; font-size: 1.8rem; background: none; border: none; cursor: pointer; color: var(--c-text-muted);">&times;</button>

        <span class="badge-curated" style="margin-bottom: 0.5rem;">Pedido #${order.id}</span>
        <h3 style="font-family: var(--font-heading); font-size: 1.45rem; color: #2C302E; margin: 0 0 1rem 0;">
          Pagamento &amp; Forma de Pagamento
        </h3>

        <!-- Abas de Forma de Pagamento -->
        <div style="display: flex; gap: 0.4rem; margin-bottom: 1.2rem;">
          <button type="button" class="btn ${activeTab === 'pix' ? 'btn-primary' : 'btn-outline'}" data-paytab="pix" style="flex: 1; font-size: 0.8rem; padding: 0.55rem 0.4rem;">
            ⚡ PIX (QR Code)
          </button>
          <button type="button" class="btn ${activeTab === 'card' ? 'btn-primary' : 'btn-outline'}" data-paytab="card" style="flex: 1; font-size: 0.8rem; padding: 0.55rem 0.4rem;">
            💳 Cartão (6x)
          </button>
          <button type="button" class="btn ${activeTab === 'mp_pro' ? 'btn-primary' : 'btn-outline'}" data-paytab="mp_pro" style="flex: 1; font-size: 0.8rem; padding: 0.55rem 0.4rem;">
            🛡️ Mercado Pago
          </button>
        </div>

        ${activeTab === 'pix' ? `
          <div id="pending-pix-body">
            ${pixData && pixData.qrCode ? `
              <div style="font-size: 1.4rem; font-weight: 800; color: #2E7D32; margin-bottom: 0.8rem;">
                Total PIX: R$ ${baseTotal.toFixed(2).replace('.', ',')}
              </div>
              <div style="background: #FFFFFF; padding: 1rem; border-radius: 14px; display: inline-block; border: 2px solid var(--c-mint-dark); margin-bottom: 0.9rem; box-shadow: 0 4px 15px rgba(0,0,0,0.08);">
                ${pixData.qrCodeBase64 ? `
                  <img src="data:image/jpeg;base64,${pixData.qrCodeBase64}" alt="QR Code PIX Oficial" style="width: 210px; height: 210px; display: block; border-radius: 8px;" />
                ` : `
                  <img src="https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=10&data=${encodeURIComponent(pixData.qrCode)}" alt="QR Code PIX Oficial" style="width: 210px; height: 210px; display: block; border-radius: 8px;" />
                `}
              </div>
              <p style="font-size: 0.82rem; color: var(--c-text-muted); margin-bottom: 0.8rem;">
                Escaneie o QR Code no aplicativo do seu banco ou copie o código abaixo. A confirmação é automática em poucos segundos!
              </p>
              <button type="button" id="pending-copy-pix-btn" class="btn btn-primary" style="width: 100%; margin-bottom: 0.6rem; font-size: 0.88rem;">
                📋 Copiar Chave PIX Copia e Cola
              </button>
              <button type="button" id="pending-check-pix-btn" class="btn btn-outline" style="width: 100%; font-size: 0.82rem; border-color: var(--c-mint-dark); color: #2E7D32;">
                🔄 Já Paguei! Verificar no Banco
              </button>
            ` : `
              <div style="padding: 2rem; color: var(--c-text-muted);">⏳ Gerando QR Code PIX oficial no Mercado Pago...</div>
            `}
          </div>
        ` : activeTab === 'card' ? `
          <form id="pending-card-form" style="text-align: left;">
            <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 12px; padding: 0.8rem 1rem; margin-bottom: 1rem; text-align: center;">
              <div style="font-size: 0.8rem; color: var(--c-text-muted);">Novo total no Cartão de Crédito:</div>
              <div style="font-size: 1.35rem; font-weight: 800; color: #2C302E;">R$ ${cardTotal.toFixed(2).replace('.', ',')}</div>
            </div>
            <div style="margin-bottom: 0.7rem;">
              <label style="display: block; font-size: 0.78rem; font-weight: 700; margin-bottom: 0.25rem;">Número do Cartão *</label>
              <input type="text" id="pending-card-num" class="search-input" style="width: 100%;" required placeholder="0000 0000 0000 0000" />
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.7rem; margin-bottom: 0.7rem;">
              <div>
                <label style="display: block; font-size: 0.78rem; font-weight: 700; margin-bottom: 0.25rem;">Validade *</label>
                <input type="text" id="pending-card-exp" class="search-input" style="width: 100%;" required placeholder="MM/AA" />
              </div>
              <div>
                <label style="display: block; font-size: 0.78rem; font-weight: 700; margin-bottom: 0.25rem;">CVV *</label>
                <input type="text" id="pending-card-cvv" class="search-input" style="width: 100%;" required maxlength="4" placeholder="123" />
              </div>
            </div>
            <div style="margin-bottom: 0.7rem;">
              <label style="display: block; font-size: 0.78rem; font-weight: 700; margin-bottom: 0.25rem;">Nome no Cartão *</label>
              <input type="text" id="pending-card-holder" class="search-input" style="width: 100%;" required placeholder="Como impresso no cartão" value="${customer.name || ''}" />
            </div>
            <div style="margin-bottom: 1rem;">
              <label style="display: block; font-size: 0.78rem; font-weight: 700; margin-bottom: 0.25rem;">Parcelas *</label>
              <select id="pending-card-inst" class="sort-select" style="width: 100%;">
                <option value="1">1x de R$ ${cardTotal.toFixed(2).replace('.', ',')} (sem juros)</option>
                <option value="2">2x de R$ ${(cardTotal / 2).toFixed(2).replace('.', ',')} (sem juros)</option>
                <option value="3">3x de R$ ${(cardTotal / 3).toFixed(2).replace('.', ',')} (sem juros)</option>
                <option value="6">6x de R$ ${(cardTotal / 6).toFixed(2).replace('.', ',')} (sem juros)</option>
              </select>
            </div>
            <button type="submit" id="pending-card-submit" class="btn btn-primary" style="width: 100%; padding: 0.85rem;">
              🔒 Pagar com Cartão Agora
            </button>
          </form>
        ` : `
          <div style="background: linear-gradient(135deg, #E0F2FE 0%, #FFFFFF 100%); border: 2px solid #009EE3; border-radius: 16px; padding: 1.4rem;">
            <div style="font-size: 2.2rem; margin-bottom: 0.3rem;">🛡️</div>
            <div style="font-weight: 800; font-size: 1rem; color: #0070A3; margin-bottom: 0.4rem;">
              Pagar via Mercado Pago Checkout Pro
            </div>
            <p style="font-size: 0.84rem; color: var(--c-text-main); margin-bottom: 1rem; line-height: 1.4;">
              Você será redirecionado ao ambiente oficial do Mercado Pago para escolher Cartão, Saldo Mercado Pago, Boleto ou PIX.
            </p>
            <button type="button" id="pending-mppro-btn" class="btn btn-primary" style="width: 100%; background: #009EE3; border: none; padding: 0.85rem;">
              🚀 Ir para o Mercado Pago (R$ ${baseTotal.toFixed(2).replace('.', ',')})
            </button>
          </div>
        `}
      </div>
    `;

    attachModalEvents();
  }

  function attachModalEvents() {
    const closeBtn = modal.querySelector('#pending-pay-close');
    if (closeBtn) closeBtn.addEventListener('click', closeAndCleanup);

    modal.querySelectorAll('[data-paytab]').forEach(tabBtn => {
      tabBtn.addEventListener('click', async () => {
        activeTab = tabBtn.getAttribute('data-paytab');
        if (activeTab !== 'pix' && pollInterval) {
          clearInterval(pollInterval);
          pollInterval = null;
        }
        renderModal();
        if (activeTab === 'pix') {
          const ready = await ensureRealPixQrCode();
          if (ready) {
            renderModal();
            startPixPolling(ready.paymentId);
          }
        }
      });
    });

    const copyBtn = modal.querySelector('#pending-copy-pix-btn');
    if (copyBtn && pixData?.qrCode) {
      copyBtn.addEventListener('click', () => {
        if (navigator.clipboard) {
          navigator.clipboard.writeText(pixData.qrCode).catch(() => {});
        }
        showToast('Chave PIX Copia e Cola copiada com sucesso! 📱');
        copyBtn.textContent = '✓ Chave PIX Copiada!';
      });
    }

    const checkBtn = modal.querySelector('#pending-check-pix-btn');
    if (checkBtn) {
      checkBtn.addEventListener('click', async () => {
        checkBtn.disabled = true;
        checkBtn.textContent = '⏳ Consultando banco...';
        const pid = pixData?.paymentId || order.paymentId;
        const res = await checkPaymentStatus(pid);
        if (res && (res.status === 'approved' || res.status === 'paid')) {
          await updateOrderInFirestore(order.id, {
            status: 'Pagamento Aprovado',
            statusColor: '#10B981',
            step: 2
          });
          showToast(`✅ Pagamento do Pedido #${order.id} confirmado pelo banco!`);
          closeAndCleanup();
          if (refreshCallback) refreshCallback();
        } else {
          showToast('⏳ Pagamento ainda não identificado pelo banco. Aguarde alguns instantes após pagar!');
          checkBtn.disabled = false;
          checkBtn.textContent = '🔄 Já Paguei! Verificar no Banco';
        }
      });
    }

    const cardForm = modal.querySelector('#pending-card-form');
    if (cardForm) {
      cardForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const submitBtn = modal.querySelector('#pending-card-submit');
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = '⏳ Processando cartão...';
        }

        const result = await processCreditCardPayment({
          number: modal.querySelector('#pending-card-num')?.value || '',
          expiry: modal.querySelector('#pending-card-exp')?.value || '',
          cvv: modal.querySelector('#pending-card-cvv')?.value || '',
          holderName: modal.querySelector('#pending-card-holder')?.value || '',
          installments: modal.querySelector('#pending-card-inst')?.value || 1
        }, { subtotal: cardTotal, shippingCost: 0 });

        if (!result.success) {
          showToast(`⚠️ ${result.error}`);
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = '🔒 Pagar com Cartão Agora';
          }
          return;
        }

        // Anula o PIX pendente antigo no Mercado Pago (se houver)
        const oldPid = pixData?.paymentId || order.paymentId;
        if (oldPid && /^\d+$/.test(String(oldPid))) {
          await cancelPixPayment(oldPid).catch(() => {});
        }

        await updateOrderInFirestore(order.id, {
          paymentMethod: 'Cartão de Crédito',
          paymentId: result.paymentId,
          total: cardTotal,
          status: 'Pagamento Aprovado',
          statusColor: '#10B981',
          step: 2
        });

        showToast(`✅ Forma de pagamento alterada para Cartão e Pedido #${order.id} aprovado!`);
        closeAndCleanup();
        if (refreshCallback) refreshCallback();
      });
    }

    const mpProBtn = modal.querySelector('#pending-mppro-btn');
    if (mpProBtn) {
      mpProBtn.addEventListener('click', async () => {
        mpProBtn.disabled = true;
        mpProBtn.textContent = '⏳ Conectando ao Mercado Pago...';

        const prefRes = await createCheckoutProPreference({
          orderId: order.id,
          subtotal: baseTotal,
          shippingCost: 0,
          paymentMethod: 'card',
          customerName: customer.name || 'Cliente EstiloBazar',
          customerEmail: customer.email || 'compras@estilobazar.com.br',
          customerCpf: customer.cpf || '23851493036'
        });

        if (prefRes && prefRes.success && prefRes.initPoint) {
          await updateOrderInFirestore(order.id, {
            paymentMethod: 'Mercado Pago Checkout Pro',
            status: 'Aguardando Pagamento no Mercado Pago'
          });
          window.location.href = prefRes.initPoint;
        } else {
          showToast(`⚠️ ${(prefRes && prefRes.error) || 'Não foi possível conectar ao Mercado Pago.'}`);
          mpProBtn.disabled = false;
          mpProBtn.textContent = `🚀 Ir para o Mercado Pago (R$ ${baseTotal.toFixed(2).replace('.', ',')})`;
        }
      });
    }
  }

  document.body.appendChild(modal);
  renderModal();

  if (activeTab === 'pix') {
    ensureRealPixQrCode().then(ready => {
      if (ready) {
        renderModal();
        startPixPolling(ready.paymentId);
      }
    });
  }
}
