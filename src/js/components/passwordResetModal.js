import {
  requestCustomerPasswordReset,
  verifyResetCode,
  completePasswordReset,
  evaluatePasswordStrength
} from '../services/customerService.js';
import { showToast } from '../utils/storage.js';

let lastResetSentAt = 0;
const RESEND_COOLDOWN_MS = 60 * 1000;

function escapeHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Modal profissional de "Esqueci minha senha" (com proteção anti-enumeração e cooldown anti-spam)
 */
export function openForgotPasswordModal(prefilledEmail = '') {
  const existing = document.getElementById('forgot-password-modal');
  if (existing) existing.remove();

  let cooldownTimer = null;

  const modal = document.createElement('div');
  modal.className = 'modal-overlay active';
  modal.id = 'forgot-password-modal';
  modal.style.cssText = 'position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(44, 48, 46, 0.72); backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center; z-index: 10005; padding: 1rem;';

  const closeModal = () => {
    if (cooldownTimer) clearInterval(cooldownTimer);
    modal.remove();
  };

  function renderRequestStep(emailValue = prefilledEmail) {
    modal.innerHTML = `
      <div class="modal-card" style="background: #FFFFFF !important; max-width: 460px; width: 100%; padding: 2.2rem 2rem; border-radius: 22px; box-shadow: 0 25px 60px rgba(0,0,0,0.35); border: 1px solid rgba(196, 230, 197, 0.9); position: relative;">
        <button type="button" class="modal-close" id="fp-close-btn" aria-label="Fechar" style="position: absolute; top: 14px; right: 18px; font-size: 1.8rem; background: none; border: none; cursor: pointer; color: var(--c-text-muted);">&times;</button>

        <div style="text-align: center; margin-bottom: 1.4rem;">
          <div style="width: 56px; height: 56px; border-radius: 50%; background: var(--c-pink-light); color: var(--c-pink-dark); display: inline-flex; align-items: center; justify-content: center; font-size: 1.6rem; margin-bottom: 0.8rem;">
            🔐
          </div>
          <h3 style="font-family: var(--font-heading); font-size: 1.5rem; margin: 0 0 0.4rem 0; color: var(--c-text-main);">
            Recuperar Acesso com Segurança
          </h3>
          <p style="font-size: 0.86rem; color: var(--c-text-muted); margin: 0; line-height: 1.45;">
            Informe o e-mail cadastrado na EstiloBazar. Enviaremos um link criptografado de uso único para você criar uma nova senha.
          </p>
        </div>

        <form id="fp-request-form">
          <div style="margin-bottom: 1rem;">
            <label for="fp-email-input" style="display: block; font-size: 0.82rem; font-weight: 700; margin-bottom: 0.35rem; color: var(--c-text-main);">
              E-mail da sua conta *
            </label>
            <input
              type="email"
              id="fp-email-input"
              class="search-input"
              style="width: 100%;"
              required
              autocomplete="email"
              placeholder="seuemail@dominio.com.br"
              value="${escapeHtml(emailValue)}"
            />
          </div>

          <div id="fp-error-box" style="display: none; background: #FEF2F2; border: 1px solid #FCA5A5; color: #B91C1C; padding: 0.65rem 0.85rem; border-radius: 10px; font-size: 0.82rem; margin-bottom: 1rem;"></div>

          <button type="submit" id="fp-submit-btn" class="btn btn-primary" style="width: 100%; padding: 0.85rem; font-size: 0.95rem;">
            📩 Enviar Link Seguro de Redefinição
          </button>
        </form>

        <div style="margin-top: 1.2rem; padding-top: 1rem; border-top: 1px solid rgba(0,0,0,0.06); text-align: center; font-size: 0.78rem; color: var(--c-text-muted);">
          🛡️ Protegido por Firebase Authentication • Link válido por tempo limitado
        </div>
      </div>
    `;

    modal.querySelector('#fp-close-btn')?.addEventListener('click', closeModal);

    const form = modal.querySelector('#fp-request-form');
    const emailInput = modal.querySelector('#fp-email-input');
    const errorBox = modal.querySelector('#fp-error-box');
    const submitBtn = modal.querySelector('#fp-submit-btn');

    emailInput?.focus();

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = emailInput.value.trim().toLowerCase();
      errorBox.style.display = 'none';

      const remaining = Math.ceil((RESEND_COOLDOWN_MS - (Date.now() - lastResetSentAt)) / 1000);
      if (remaining > 0) {
        errorBox.textContent = `Aguarde ${remaining}s antes de solicitar um novo link de recuperação.`;
        errorBox.style.display = 'block';
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = '⏳ Enviando link seguro...';

      const res = await requestCustomerPasswordReset(email);
      if (res.success) {
        lastResetSentAt = Date.now();
        renderSentStep(email);
      } else {
        errorBox.textContent = res.error;
        errorBox.style.display = 'block';
        submitBtn.disabled = false;
        submitBtn.textContent = '📩 Enviar Link Seguro de Redefinição';
      }
    });
  }

  function renderSentStep(email) {
    modal.innerHTML = `
      <div class="modal-card" style="background: #FFFFFF !important; max-width: 460px; width: 100%; padding: 2.2rem 2rem; border-radius: 22px; box-shadow: 0 25px 60px rgba(0,0,0,0.35); border: 1px solid rgba(196, 230, 197, 0.9); position: relative; text-align: center;">
        <button type="button" class="modal-close" id="fp-close-btn" aria-label="Fechar" style="position: absolute; top: 14px; right: 18px; font-size: 1.8rem; background: none; border: none; cursor: pointer; color: var(--c-text-muted);">&times;</button>

        <div style="width: 60px; height: 60px; border-radius: 50%; background: #DCFCE7; color: #15803D; display: inline-flex; align-items: center; justify-content: center; font-size: 1.8rem; margin-bottom: 0.9rem;">
          ✅
        </div>

        <h3 style="font-family: var(--font-heading); font-size: 1.45rem; margin: 0 0 0.5rem 0; color: var(--c-text-main);">
          Verifique seu E-mail
        </h3>

        <p style="font-size: 0.88rem; color: var(--c-text-muted); line-height: 1.5; margin-bottom: 1rem;">
          Se existir uma conta cadastrada com <strong>${escapeHtml(email)}</strong>, enviamos um link seguro para redefinir sua senha.
        </p>

        <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 12px; padding: 0.9rem 1rem; text-align: left; font-size: 0.8rem; color: #475569; margin-bottom: 1.2rem; line-height: 1.5;">
          <div><strong>Dicas caso não encontre:</strong></div>
          <div>• Confira as pastas <strong>Spam</strong>, <strong>Lixo Eletrônico</strong> ou <strong>Promoções</strong>.</div>
          <div>• O link expira automaticamente por segurança e só pode ser usado uma vez.</div>
        </div>

        <div style="display: flex; flex-direction: column; gap: 0.6rem;">
          <button type="button" id="fp-done-btn" class="btn btn-primary" style="width: 100%; padding: 0.8rem;">
            Voltar para o Login
          </button>
          <button type="button" id="fp-resend-btn" class="btn btn-outline" disabled style="width: 100%; font-size: 0.82rem; padding: 0.65rem;">
            Reenviar link em 60s
          </button>
        </div>
      </div>
    `;

    modal.querySelector('#fp-close-btn')?.addEventListener('click', closeModal);
    modal.querySelector('#fp-done-btn')?.addEventListener('click', closeModal);

    const resendBtn = modal.querySelector('#fp-resend-btn');
    const updateCooldown = () => {
      const remaining = Math.ceil((RESEND_COOLDOWN_MS - (Date.now() - lastResetSentAt)) / 1000);
      if (!resendBtn) return;
      if (remaining > 0) {
        resendBtn.disabled = true;
        resendBtn.textContent = `Reenviar link em ${remaining}s`;
      } else {
        resendBtn.disabled = false;
        resendBtn.textContent = '🔄 Não recebi — Reenviar link';
        if (cooldownTimer) {
          clearInterval(cooldownTimer);
          cooldownTimer = null;
        }
      }
    };

    updateCooldown();
    cooldownTimer = setInterval(updateCooldown, 1000);

    resendBtn?.addEventListener('click', async () => {
      resendBtn.disabled = true;
      resendBtn.textContent = '⏳ Reenviando...';
      const res = await requestCustomerPasswordReset(email);
      if (res.success) {
        lastResetSentAt = Date.now();
        showToast('📧 Novo link de redefinição enviado!');
        updateCooldown();
        cooldownTimer = setInterval(updateCooldown, 1000);
      } else {
        showToast(`⚠️ ${res.error}`);
        resendBtn.disabled = false;
        resendBtn.textContent = '🔄 Não recebi — Reenviar link';
      }
    });
  }

  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  document.body.appendChild(modal);
  renderRequestStep(prefilledEmail);
}

/**
 * Modal seguro para definir a nova senha ao abrir o link de recuperação (?mode=resetPassword&oobCode=...)
 */
export async function openConfirmPasswordResetModal(oobCode) {
  const existing = document.getElementById('confirm-reset-modal');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.className = 'modal-overlay active';
  modal.id = 'confirm-reset-modal';
  modal.style.cssText = 'position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(44, 48, 46, 0.78); backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center; z-index: 10006; padding: 1rem;';

  modal.innerHTML = `
    <div class="modal-card" style="background: #FFFFFF !important; max-width: 460px; width: 100%; padding: 2.2rem 2rem; border-radius: 22px; text-align: center;">
      <div style="font-size: 2rem; margin-bottom: 0.6rem;">🔐</div>
      <p style="font-size: 0.9rem; color: var(--c-text-muted);">Validando link seguro de redefinição...</p>
    </div>
  `;
  document.body.appendChild(modal);

  // Limpa o oobCode da URL imediatamente por segurança (evita vazamento via histórico/Referer)
  try {
    const cleanUrl = `${window.location.origin}${window.location.pathname}#minha-conta`;
    window.history.replaceState({}, document.title, cleanUrl);
  } catch (_) {}

  const verification = await verifyResetCode(oobCode);

  if (!verification.success) {
    modal.innerHTML = `
      <div class="modal-card" style="background: #FFFFFF !important; max-width: 460px; width: 100%; padding: 2.2rem 2rem; border-radius: 22px; text-align: center; position: relative;">
        <div style="font-size: 2.5rem; margin-bottom: 0.6rem;">⚠️</div>
        <h3 style="font-family: var(--font-heading); font-size: 1.4rem; margin: 0 0 0.5rem 0;">Link Inválido ou Expirado</h3>
        <p style="font-size: 0.88rem; color: var(--c-text-muted); margin-bottom: 1.4rem;">${escapeHtml(verification.error)}</p>
        <div style="display: flex; gap: 0.6rem; justify-content: center;">
          <button type="button" id="cr-new-link-btn" class="btn btn-primary">Solicitar Novo Link</button>
          <button type="button" id="cr-close-btn" class="btn btn-outline">Fechar</button>
        </div>
      </div>
    `;
    modal.querySelector('#cr-close-btn')?.addEventListener('click', () => modal.remove());
    modal.querySelector('#cr-new-link-btn')?.addEventListener('click', () => {
      modal.remove();
      openForgotPasswordModal('');
    });
    return;
  }

  modal.innerHTML = `
    <div class="modal-card" style="background: #FFFFFF !important; max-width: 470px; width: 100%; padding: 2.2rem 2rem; border-radius: 22px; box-shadow: 0 25px 60px rgba(0,0,0,0.35); border: 1px solid rgba(196, 230, 197, 0.9); position: relative;">
      <button type="button" class="modal-close" id="cr-close-btn" aria-label="Fechar" style="position: absolute; top: 14px; right: 18px; font-size: 1.8rem; background: none; border: none; cursor: pointer; color: var(--c-text-muted);">&times;</button>

      <div style="text-align: center; margin-bottom: 1.3rem;">
        <div style="width: 54px; height: 54px; border-radius: 50%; background: #DCFCE7; color: #15803D; display: inline-flex; align-items: center; justify-content: center; font-size: 1.5rem; margin-bottom: 0.7rem;">
          🔑
        </div>
        <h3 style="font-family: var(--font-heading); font-size: 1.45rem; margin: 0 0 0.3rem 0;">Criar Nova Senha</h3>
        <p style="font-size: 0.84rem; color: var(--c-text-muted); margin: 0;">
          Conta verificada: <strong>${escapeHtml(verification.email)}</strong>
        </p>
      </div>

      <form id="cr-form">
        <div style="margin-bottom: 0.9rem;">
          <label for="cr-new-pass" style="display: block; font-size: 0.82rem; font-weight: 700; margin-bottom: 0.3rem;">Nova Senha *</label>
          <div style="position: relative;">
            <input type="password" id="cr-new-pass" class="search-input" style="width: 100%; padding-right: 2.6rem;" required autocomplete="new-password" placeholder="Mínimo 8 caracteres fortes" />
            <button type="button" id="cr-toggle-pass" style="position: absolute; right: 10px; top: 50%; transform: translateY(-50%); background: none; border: none; cursor: pointer; font-size: 1rem;" title="Mostrar/ocultar senha">👁️</button>
          </div>
          <div style="height: 5px; background: #E5E7EB; border-radius: 99px; margin-top: 0.5rem; overflow: hidden;">
            <div id="cr-strength-bar" style="height: 100%; width: 0%; transition: all 0.2s;"></div>
          </div>
          <div id="cr-strength-label" style="font-size: 0.75rem; font-weight: 700; margin-top: 0.3rem; color: var(--c-text-muted);"></div>
          <div id="cr-checklist" style="font-size: 0.75rem; color: #64748B; margin-top: 0.4rem; display: grid; grid-template-columns: 1fr 1fr; gap: 0.25rem;">
            <span id="chk-len">○ Mín. 8 caracteres</span>
            <span id="chk-up">○ 1 letra maiúscula</span>
            <span id="chk-low">○ 1 letra minúscula</span>
            <span id="chk-num">○ 1 número</span>
          </div>
        </div>

        <div style="margin-bottom: 1rem;">
          <label for="cr-confirm-pass" style="display: block; font-size: 0.82rem; font-weight: 700; margin-bottom: 0.3rem;">Confirmar Nova Senha *</label>
          <input type="password" id="cr-confirm-pass" class="search-input" style="width: 100%;" required autocomplete="new-password" placeholder="Repita a nova senha" />
        </div>

        <div id="cr-error-box" style="display: none; background: #FEF2F2; border: 1px solid #FCA5A5; color: #B91C1C; padding: 0.65rem 0.85rem; border-radius: 10px; font-size: 0.82rem; margin-bottom: 1rem;"></div>

        <button type="submit" id="cr-submit-btn" class="btn btn-primary" style="width: 100%; padding: 0.85rem;">
          🛡️ Salvar Nova Senha
        </button>
      </form>
    </div>
  `;

  modal.querySelector('#cr-close-btn')?.addEventListener('click', () => modal.remove());

  const newPassInput = modal.querySelector('#cr-new-pass');
  const confirmInput = modal.querySelector('#cr-confirm-pass');
  const toggleBtn = modal.querySelector('#cr-toggle-pass');
  const bar = modal.querySelector('#cr-strength-bar');
  const label = modal.querySelector('#cr-strength-label');
  const errBox = modal.querySelector('#cr-error-box');
  const submitBtn = modal.querySelector('#cr-submit-btn');

  toggleBtn?.addEventListener('click', () => {
    const isPass = newPassInput.type === 'password';
    newPassInput.type = isPass ? 'text' : 'password';
    confirmInput.type = isPass ? 'text' : 'password';
  });

  newPassInput?.addEventListener('input', () => {
    const s = evaluatePasswordStrength(newPassInput.value);
    if (bar) {
      bar.style.width = `${(s.score / 4) * 100}%`;
      bar.style.background = s.color;
    }
    if (label) {
      label.textContent = newPassInput.value ? `Força da senha: ${s.label}` : '';
      label.style.color = s.color;
    }
    const setChk = (id, ok, text) => {
      const el = modal.querySelector(id);
      if (el) {
        el.textContent = `${ok ? '✓' : '○'} ${text}`;
        el.style.color = ok ? '#15803D' : '#64748B';
      }
    };
    setChk('#chk-len', s.checks.length, 'Mín. 8 caracteres');
    setChk('#chk-up', s.checks.upper, '1 letra maiúscula');
    setChk('#chk-low', s.checks.lower, '1 letra minúscula');
    setChk('#chk-num', s.checks.number, '1 número');
  });

  modal.querySelector('#cr-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.style.display = 'none';

    const p1 = newPassInput.value;
    const p2 = confirmInput.value;
    if (p1 !== p2) {
      errBox.textContent = 'As senhas digitadas não coincidem.';
      errBox.style.display = 'block';
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = '⏳ Atualizando senha...';

    const res = await completePasswordReset(oobCode, p1);
    if (res.success) {
      showToast('✅ Senha alterada com sucesso! Faça login com sua nova senha.');
      modal.remove();
      window.location.hash = 'minha-conta';
    } else {
      errBox.textContent = res.error;
      errBox.style.display = 'block';
      submitBtn.disabled = false;
      submitBtn.textContent = '🛡️ Salvar Nova Senha';
    }
  });
}
