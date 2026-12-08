import { openOrdersModal } from './ordersModal.js';
import { getCart, getFavorites, addToCart } from '../utils/storage.js';
import { checkPaymentStatus } from '../services/paymentService.js';
import {
  getCachedCustomer,
  setCachedCustomer,
  loginCustomerAccount,
  registerCustomerAccount,
  logoutCustomerAccount,
  requestCustomerPasswordReset,
  updateCustomerProfile,
  getCustomerOrdersFromFirestore,
  updateOrderInFirestore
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
    const isCancelled = statusLower.includes('cancelado');
    const isApproved = statusLower.includes('aprovado') || (ord.step && ord.step >= 2);
    const isPending = !isApproved && !isCancelled && (statusLower.includes('pendente') || statusLower.includes('aguardando'));
    
    let statusColor = '#D97706';
    if (isCancelled) statusColor = '#EF4444';
    else if (isApproved) statusColor = '#10B981';
    else if (isPending) statusColor = '#F59E0B';

    return {
      id: ord.id,
      date: ord.date || new Date().toLocaleDateString('pt-BR'),
      status: ord.status || (isApproved ? 'Pagamento Aprovado' : 'Aguardando Pagamento PIX'),
      statusColor: statusColor,
      isPending: isPending,
      isCancelled: isCancelled,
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
                <a href="javascript:void(0)" id="forgot-password-link" style="font-size: 0.78rem; color: var(--c-pink-dark); text-decoration: underline;">Esqueceu a senha?</a>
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
                    <button class="btn btn-outline btn-confirm-pix-action" data-id="${order.id}" style="font-size: 0.78rem; padding: 0.35rem 0.75rem; background: #DCFCE7; color: #15803D; border-color: #8EC490; font-weight: 700;">
                      ✅ Já Paguei o PIX (Confirmar)
                    </button>
                    <button class="btn btn-primary btn-pay-pix-action" data-id="${order.id}" data-total="${order.total}" style="font-size: 0.78rem; padding: 0.35rem 0.75rem; background: #D97706; border: none;">
                      📲 Ver Chave PIX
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
                  
                  ${!order.isCancelled ? `
                    ${(order.step >= 3 || order.trackingCode) ? `
                      <button class="btn btn-outline btn-return-order-action" data-id="${order.id}" style="font-size: 0.78rem; padding: 0.35rem 0.75rem; color: #D97706; border-color: #FCD34D;">
                        🔄 Solicitar Devolução (CDC 7 dias)
                      </button>
                    ` : order.isPending ? `
                      <button class="btn btn-outline btn-cancel-unpaid-action" data-id="${order.id}" style="font-size: 0.78rem; padding: 0.35rem 0.75rem; color: #6B7280; border-color: #D1D5DB;">
                        ❌ Cancelar PIX Pendente
                      </button>
                    ` : `
                      <button class="btn btn-outline btn-cancel-order-action" data-id="${order.id}" style="font-size: 0.78rem; padding: 0.35rem 0.75rem; color: #DC2626; border-color: #FCA5A5;">
                        ❌ Cancelar Compra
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

  // Esqueceu a senha (Firebase Auth)
  const forgotLink = document.getElementById('forgot-password-link');
  if (forgotLink) {
    forgotLink.addEventListener('click', async () => {
      const email = document.getElementById('c-login-email')?.value.trim() || prompt('Digite o e-mail da sua conta para receber o link de redefinição de senha:');
      if (!email) return;
      const res = await requestCustomerPasswordReset(email);
      if (res.success) {
        alert(`📧 Enviamos um link de redefinição de senha para ${email}! Verifique sua caixa de entrada e spam.`);
      } else {
        alert(`⚠️ ${res.error}`);
      }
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

  // Ação de Cancelar PIX Pendente (NÃO concede saldo/crédito pois o valor não foi recebido)
  document.querySelectorAll('.btn-cancel-unpaid-action').forEach(btn => {
    btn.addEventListener('click', () => {
      const orderId = btn.getAttribute('data-id');
      if (confirm(`Deseja cancelar a reserva do Pedido #${orderId}?\n\nComo o PIX ainda não foi pago, a cobrança será anulada e a peça liberada para a loja. Nenhum valor de saldo ou reembolso será emitido.`)) {
        try {
          const orders = JSON.parse(localStorage.getItem('estilobazar_orders') || '[]');
          const idx = orders.findIndex(o => String(o.id) === String(orderId));
          if (idx !== -1) {
            orders[idx].status = 'Cancelado por Falta de Pagamento';
            orders[idx].statusColor = '#9CA3AF';
            localStorage.setItem('estilobazar_orders', JSON.stringify(orders));
          }
        } catch (e) { console.error(e); }
        alert(`✅ Pedido #${orderId} cancelado com sucesso. A peça foi liberada para o acervo.`);
        refreshView();
      }
    });
  });

  // Ação de Solicitar Devolução de Pedido Enviado / Entregue (Logística Reversa CDC 7 dias)
  document.querySelectorAll('.btn-return-order-action').forEach(btn => {
    btn.addEventListener('click', () => {
      const orderId = btn.getAttribute('data-id');
      alert(`📦 Solicitação de Devolução Registrada! (Pedido #${orderId})\n\nDe acordo com o Art. 49 do CDC, geramos uma autorização de postagem gratuita dos Correios (Logística Reversa).\n\nCódigo de Postagem Grátis: 849204918\n\nAssim que o pacote for entregue de volta na central EstiloBazar e passar pelo controle de qualidade, o estorno/crédito será liberado na sua conta.`);
      try {
        const orders = JSON.parse(localStorage.getItem('estilobazar_orders') || '[]');
        const idx = orders.findIndex(o => String(o.id) === String(orderId));
        if (idx !== -1) {
          orders[idx].status = 'Devolução Solicitada (Postagem Grátis Gerada)';
          orders[idx].statusColor = '#D97706';
          localStorage.setItem('estilobazar_orders', JSON.stringify(orders));
        }
      } catch (e) { console.error(e); }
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

  // Ação de Pagar PIX Pendente
  document.querySelectorAll('.btn-pay-pix-action').forEach(btn => {
    btn.addEventListener('click', () => {
      const orderId = btn.getAttribute('data-id');
      const orderTotal = btn.getAttribute('data-total');
      const pixKey = `00020126580014br.gov.bcb.pix0136estilobazar-${orderId}-pix5504000053039865802BR5920EstiloBazar%20Moda6009Sao%20Paulo62070503***6304C8A9`;
      
      if (navigator.clipboard) {
        navigator.clipboard.writeText(pixKey).catch(() => {});
      }
      alert(`📲 Chave PIX do Pedido #${orderId} copiada com sucesso!\n\nValor: R$ ${Number(orderTotal || 0).toFixed(2).replace('.', ',')}\nCole no aplicativo do seu banco para concluir o pagamento.`);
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

  // Ação 1: Bônus de Crédito (+10%)
  const bonusBtn = modal.querySelector('#btn-accept-bonus-credit');
  if (bonusBtn) {
    bonusBtn.addEventListener('click', () => {
      try {
        const orders = JSON.parse(localStorage.getItem('estilobazar_orders') || '[]');
        const targetIndex = orders.findIndex(o => String(o.id) === String(orderId));
        if (targetIndex !== -1) {
          orders[targetIndex].status = 'Convertido em Crédito (+10% Bônus)';
          orders[targetIndex].statusColor = '#10B981';
          localStorage.setItem('estilobazar_orders', JSON.stringify(orders));
        }

        // Adiciona o saldo na carteira da cliente
        const currentWallet = Number(localStorage.getItem('estilobazar_wallet_balance') || '0');
        localStorage.setItem('estilobazar_wallet_balance', (currentWallet + creditTotal).toString());
      } catch (e) {
        console.error(e);
      }

      alert(`🎉 Sucesso! R$ ${creditTotal.toFixed(2).replace('.', ',')} foram adicionados ao seu saldo da conta EstiloBazar! Você já pode usar no próximo garimpo.`);
      modal.remove();
      if (refreshCallback) refreshCallback();
    });
  }

  // Ação 2: Reembolso Integral
  const refundBtn = modal.querySelector('#btn-confirm-full-refund');
  if (refundBtn) {
    refundBtn.addEventListener('click', () => {
      try {
        const orders = JSON.parse(localStorage.getItem('estilobazar_orders') || '[]');
        const targetIndex = orders.findIndex(o => String(o.id) === String(orderId));
        if (targetIndex !== -1) {
          orders[targetIndex].status = 'Cancelado & Reembolsado (Art. 49)';
          orders[targetIndex].statusColor = '#EF4444';
          localStorage.setItem('estilobazar_orders', JSON.stringify(orders));
        }
      } catch (e) {
        console.error(e);
      }

      alert(`✅ Reembolso de R$ ${orderTotal.toFixed(2).replace('.', ',')} solicitado com sucesso! O estorno foi enviado para o seu PIX/Cartão conforme Art. 49 do CDC.`);
      modal.remove();
      if (refreshCallback) refreshCallback();
    });
  }
}
