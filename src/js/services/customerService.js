// Serviço de Conta do Cliente (Firebase Auth) & Pedidos (Cloud Firestore)
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  verifyPasswordResetCode,
  confirmPasswordReset,
  reauthenticateWithCredential,
  EmailAuthProvider,
  updatePassword,
  onAuthStateChanged
} from 'firebase/auth';
import {
  doc,
  setDoc,
  getDoc,
  updateDoc,
  collection,
  query,
  where,
  getDocs
} from 'firebase/firestore';
import { auth, db } from '../utils/firebase.js';

const CUSTOMER_STORAGE_KEY = 'estilobazar_customer_user';
const ORDERS_STORAGE_KEY = 'estilobazar_orders';
const PIX_CACHE_STORAGE_KEY = 'estilobazar_pix_cache';

export function savePixCache(orderId, pixData) {
  if (!orderId || !pixData || !pixData.qrCode) return;
  try {
    const cache = JSON.parse(localStorage.getItem(PIX_CACHE_STORAGE_KEY) || '{}');
    cache[String(orderId)] = {
      paymentId: pixData.paymentId || null,
      qrCode: pixData.qrCode,
      qrCodeBase64: pixData.qrCodeBase64 || null,
      totalAmount: pixData.totalAmount || null,
      expiresAt: pixData.expiresAt || null
    };
    localStorage.setItem(PIX_CACHE_STORAGE_KEY, JSON.stringify(cache));
  } catch (_) {}
}

export function getPixCache(orderId) {
  if (!orderId) return null;
  try {
    const cache = JSON.parse(localStorage.getItem(PIX_CACHE_STORAGE_KEY) || '{}');
    return cache[String(orderId)] || null;
  } catch {
    return null;
  }
}

export function getCachedCustomer() {
  const raw = localStorage.getItem(CUSTOMER_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function setCachedCustomer(userObj) {
  if (!userObj) {
    localStorage.removeItem(CUSTOMER_STORAGE_KEY);
  } else {
    localStorage.setItem(CUSTOMER_STORAGE_KEY, JSON.stringify(userObj));
  }
}

// Mantém o cache sincronizado quando o Firebase Auth restaura a sessão do cliente
onAuthStateChanged(auth, async (fbUser) => {
  if (!fbUser) return;
  try {
    const snap = await getDoc(doc(db, 'customers', fbUser.uid));
    if (snap.exists()) {
      const profile = snap.data();
      setCachedCustomer({ uid: fbUser.uid, ...profile });
      window.dispatchEvent(new CustomEvent('customer-auth-changed', { detail: profile }));
    }
  } catch (err) {
    console.warn('⚠️ Não foi possível sincronizar perfil do cliente:', err.message);
  }
});

function formatAuthError(error) {
  const code = error?.code || '';
  if (code === 'auth/email-already-in-use') {
    return 'Este e-mail já possui uma conta cadastrada. Faça login para continuar.';
  }
  if (code === 'auth/weak-password') {
    return 'A senha deve ter pelo menos 6 caracteres.';
  }
  if (code === 'auth/invalid-email') {
    return 'E-mail inválido. Verifique e tente novamente.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'E-mail ou senha incorretos.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Muitas tentativas. Aguarde alguns instantes e tente novamente.';
  }
  return error?.message || 'Erro ao autenticar conta.';
}

/**
 * Cria uma nova conta de cliente no Firebase Auth e salva o perfil completo no Firestore
 */
export async function registerCustomerAccount(data) {
  const email = (data.email || '').trim().toLowerCase();
  const password = data.password || '';

  if (!email || !email.includes('@')) {
    return { success: false, error: 'Informe um e-mail válido.' };
  }
  if (password.length < 6) {
    return { success: false, error: 'A senha precisa ter no mínimo 6 caracteres.' };
  }

  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    const uid = cred.user.uid;
    const now = new Date().toISOString();

    const profile = {
      uid,
      name: (data.name || '').trim(),
      email,
      phone: (data.phone || '').trim(),
      cpf: (data.cpf || '').trim(),
      cep: (data.cep || '').trim(),
      address: (data.address || '').trim(),
      number: (data.number || '').trim(),
      bairro: (data.bairro || '').trim(),
      city: (data.city || '').trim(),
      uf: (data.uf || '').trim().toUpperCase(),
      role: 'customer',
      createdAt: now,
      updatedAt: now
    };

    try {
      await setDoc(doc(db, 'customers', uid), profile);
    } catch (fsErr) {
      console.warn('⚠️ Conta criada no Auth, mas falha ao gravar perfil no Firestore:', fsErr.message);
    }

    setCachedCustomer(profile);
    window.dispatchEvent(new CustomEvent('customer-auth-changed', { detail: profile }));
    return { success: true, user: profile };
  } catch (error) {
    return { success: false, code: error.code, error: formatAuthError(error) };
  }
}

/**
 * Faz login de cliente existente no Firebase Auth e carrega o perfil do Firestore
 */
export async function loginCustomerAccount(emailInput, password) {
  const email = (emailInput || '').trim().toLowerCase();

  try {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    const uid = cred.user.uid;
    let profile = null;

    try {
      const snap = await getDoc(doc(db, 'customers', uid));
      if (snap.exists()) {
        profile = { uid, ...snap.data() };
      }
    } catch (fsErr) {
      console.warn('⚠️ Falha ao ler perfil no Firestore:', fsErr.message);
    }

    if (!profile) {
      const fallbackName = email.split('@')[0];
      profile = {
        uid,
        name: fallbackName.charAt(0).toUpperCase() + fallbackName.slice(1),
        email,
        phone: '',
        cpf: '',
        cep: '',
        address: '',
        number: '',
        bairro: '',
        city: '',
        uf: '',
        role: 'customer',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      try {
        await setDoc(doc(db, 'customers', uid), profile, { merge: true });
      } catch (_) {}
    }

    setCachedCustomer(profile);
    window.dispatchEvent(new CustomEvent('customer-auth-changed', { detail: profile }));
    return { success: true, user: profile };
  } catch (error) {
    return { success: false, code: error.code, error: formatAuthError(error) };
  }
}

/**
 * Faz logout da conta do cliente
 */
export async function logoutCustomerAccount() {
  try {
    await signOut(auth);
  } catch (err) {
    console.warn('⚠️ Erro ao sair do Firebase Auth:', err.message);
  }
  setCachedCustomer(null);
  window.dispatchEvent(new CustomEvent('customer-auth-changed', { detail: null }));
}

/**
 * Valida força da senha segundo boas práticas de segurança (mín. 8 chars, maiúscula, minúscula e número)
 */
export function evaluatePasswordStrength(password = '') {
  const checks = {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    number: /\d/.test(password)
  };
  const score = Object.values(checks).filter(Boolean).length;
  const levels = [
    { label: 'Muito fraca', color: '#DC2626' },
    { label: 'Fraca', color: '#EF4444' },
    { label: 'Média', color: '#F59E0B' },
    { label: 'Boa', color: '#10B981' },
    { label: 'Forte', color: '#15803D' }
  ];
  return {
    valid: checks.length && checks.upper && checks.lower && checks.number,
    checks,
    score,
    ...levels[score]
  };
}

/**
 * Envia e-mail oficial de redefinição de senha pelo Firebase Auth (em Português, com proteção anti-enumeração)
 */
export async function requestCustomerPasswordReset(emailInput) {
  const email = (emailInput || '').trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { success: false, error: 'Informe um endereço de e-mail válido.' };
  }

  try {
    auth.languageCode = 'pt';
    const actionCodeSettings = {
      url: `${window.location.origin}/#minha-conta`,
      handleCodeInApp: false
    };
    await sendPasswordResetEmail(auth, email, actionCodeSettings);
    return { success: true };
  } catch (error) {
    // Segurança (OWASP): não revela se o e-mail existe ou não na base
    if (error?.code === 'auth/user-not-found') {
      return { success: true };
    }
    if (error?.code === 'auth/unauthorized-continue-uri' || error?.code === 'auth/invalid-continue-uri') {
      // Fallback sem continueUrl caso o domínio ainda não esteja na whitelist de Authorized Domains do Firebase
      try {
        await sendPasswordResetEmail(auth, email);
        return { success: true };
      } catch (fallbackErr) {
        if (fallbackErr?.code === 'auth/user-not-found') return { success: true };
        return { success: false, error: formatAuthError(fallbackErr) };
      }
    }
    return { success: false, error: formatAuthError(error) };
  }
}

/**
 * Verifica um código criptográfico (oobCode) de redefinição de senha do Firebase Auth
 */
export async function verifyResetCode(oobCode) {
  try {
    const email = await verifyPasswordResetCode(auth, oobCode);
    return { success: true, email };
  } catch (error) {
    return {
      success: false,
      error: 'Este link de redefinição expirou ou já foi utilizado. Solicite um novo link.'
    };
  }
}

/**
 * Conclui a redefinição de senha usando o oobCode validado do Firebase Auth
 */
export async function completePasswordReset(oobCode, newPassword) {
  const strength = evaluatePasswordStrength(newPassword);
  if (!strength.valid) {
    return {
      success: false,
      error: 'A nova senha precisa ter no mínimo 8 caracteres, incluindo letra maiúscula, minúscula e número.'
    };
  }
  try {
    await confirmPasswordReset(auth, oobCode, newPassword);
    return { success: true };
  } catch (error) {
    if (error?.code === 'auth/expired-action-code' || error?.code === 'auth/invalid-action-code') {
      return { success: false, error: 'Link expirado ou inválido. Solicite um novo e-mail de recuperação.' };
    }
    return { success: false, error: formatAuthError(error) };
  }
}

/**
 * Altera a senha do cliente logado exigindo reautenticação com a senha atual
 */
export async function changeCustomerPassword(currentPassword, newPassword) {
  const user = auth.currentUser;
  if (!user || !user.email) {
    return { success: false, error: 'Sua sessão expirou. Faça login novamente para alterar sua senha.' };
  }

  const strength = evaluatePasswordStrength(newPassword);
  if (!strength.valid) {
    return {
      success: false,
      error: 'A nova senha precisa ter no mínimo 8 caracteres, incluindo letra maiúscula, minúscula e número.'
    };
  }

  if (currentPassword === newPassword) {
    return { success: false, error: 'A nova senha deve ser diferente da senha atual.' };
  }

  try {
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, newPassword);
    return { success: true };
  } catch (error) {
    if (error?.code === 'auth/wrong-password' || error?.code === 'auth/invalid-credential') {
      return { success: false, error: 'A senha atual informada está incorreta.' };
    }
    if (error?.code === 'auth/requires-recent-login') {
      return { success: false, error: 'Por segurança, saia e entre novamente na conta antes de alterar a senha.' };
    }
    return { success: false, error: formatAuthError(error) };
  }
}

/**
 * Atualiza os dados cadastrais e endereço do cliente no Firestore + cache local
 */
export async function updateCustomerProfile(updates) {
  const current = getCachedCustomer() || {};
  const uid = auth.currentUser?.uid || current.uid;
  const now = new Date().toISOString();
  const merged = {
    uid: uid || current.uid || '',
    name: String(updates.name ?? current.name ?? '').trim().slice(0, 120),
    email: String(updates.email ?? current.email ?? auth.currentUser?.email ?? '').trim().toLowerCase().slice(0, 254),
    phone: String(updates.phone ?? current.phone ?? '').trim().slice(0, 30),
    cpf: String(updates.cpf ?? current.cpf ?? '').trim().slice(0, 20),
    cep: String(updates.cep ?? current.cep ?? '').trim().slice(0, 15),
    address: String(updates.address ?? current.address ?? '').trim().slice(0, 200),
    number: String(updates.number ?? current.number ?? '').trim().slice(0, 30),
    bairro: String(updates.bairro ?? current.bairro ?? '').trim().slice(0, 100),
    city: String(updates.city ?? current.city ?? '').trim().slice(0, 100),
    uf: String(updates.uf ?? current.uf ?? '').trim().toUpperCase().slice(0, 2),
    role: 'customer',
    createdAt: current.createdAt || now,
    updatedAt: now
  };

  setCachedCustomer(merged);

  if (uid) {
    try {
      await setDoc(doc(db, 'customers', uid), merged, { merge: true });
    } catch (err) {
      console.warn('⚠️ Falha ao atualizar perfil no Firestore:', err.message);
    }
  }
  return { success: true, user: merged };
}

/**
 * Salva um novo pedido no Firestore (vinculado à conta do cliente) e no cache local
 */
export async function saveOrderToFirestore(orderObj) {
  const current = getCachedCustomer();
  const uid = auth.currentUser?.uid || current?.uid || null;
  const now = new Date().toISOString();

  // Payload estritamente compatível com as regras do Firestore
  const firestoreOrder = {
    id: String(orderObj.id).slice(0, 50),
    customerUid: uid ? String(uid) : '',
    customerEmail: String(orderObj.customerEmail || current?.email || '').trim().toLowerCase().slice(0, 254),
    customerName: String(orderObj.customerName || current?.name || 'Cliente').trim().slice(0, 120),
    customerPhone: String(orderObj.customerPhone || current?.phone || '').trim().slice(0, 30),
    date: String(orderObj.date || new Date().toLocaleDateString('pt-BR')).slice(0, 30),
    total: Number(orderObj.total || 0),
    items: Array.isArray(orderObj.items) ? orderObj.items.slice(0, 50) : [],
    paymentMethod: String(orderObj.paymentMethod || 'pix').slice(0, 60),
    paymentId: orderObj.paymentId != null ? String(orderObj.paymentId).slice(0, 100) : null,
    status: String(orderObj.status || 'Aguardando Pagamento PIX').slice(0, 120),
    step: Number.isInteger(orderObj.step) ? orderObj.step : 1,
    trackingCode: orderObj.trackingCode ? String(orderObj.trackingCode).slice(0, 50) : null,
    createdAt: orderObj.createdAt || now,
    updatedAt: now
  };

  // Atualiza cache local imediatamente
  try {
    const localOrders = JSON.parse(localStorage.getItem(ORDERS_STORAGE_KEY) || '[]');
    const filtered = localOrders.filter(o => String(o.id) !== String(firestoreOrder.id));
    filtered.unshift(firestoreOrder);
    localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(filtered));
  } catch (e) {
    console.error(e);
  }

  // Persiste no Firestore se o cliente estiver autenticado
  if (uid) {
    try {
      await setDoc(doc(db, 'orders', firestoreOrder.id), firestoreOrder);
    } catch (err) {
      console.warn('⚠️ Falha ao salvar pedido no Firestore:', err.message);
    }
  }

  return firestoreOrder;
}

/**
 * Atualiza um pedido existente no Firestore e no cache local
 */
export async function updateOrderInFirestore(orderId, updates) {
  const allowedUpdateKeys = ['status', 'statusColor', 'step', 'trackingCode', 'paymentMethod', 'paymentId', 'total'];
  const cleanUpdates = {};
  for (const key of allowedUpdateKeys) {
    if (key in updates && updates[key] !== undefined) {
      cleanUpdates[key] = updates[key];
    }
  }
  cleanUpdates.updatedAt = new Date().toISOString();

  // Atualiza cache local
  try {
    const localOrders = JSON.parse(localStorage.getItem(ORDERS_STORAGE_KEY) || '[]');
    const idx = localOrders.findIndex(o => String(o.id) === String(orderId));
    if (idx !== -1) {
      localOrders[idx] = { ...localOrders[idx], ...cleanUpdates };
      localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(localOrders));
    }
  } catch (e) {
    console.error(e);
  }

  // Atualiza no Firestore
  try {
    await updateDoc(doc(db, 'orders', String(orderId)), cleanUpdates);
  } catch (err) {
    console.warn('⚠️ Falha ao atualizar pedido no Firestore:', err.message);
  }
}

/**
 * Busca os pedidos do cliente autenticado no Firestore (com fallback e merge do cache local)
 */
export async function getCustomerOrdersFromFirestore() {
  const localOrders = (() => {
    try {
      return JSON.parse(localStorage.getItem(ORDERS_STORAGE_KEY) || '[]');
    } catch {
      return [];
    }
  })();

  const uid = auth.currentUser?.uid || getCachedCustomer()?.uid;
  if (!uid) return localOrders;

  try {
    const q = query(collection(db, 'orders'), where('customerUid', '==', uid));
    const snapshot = await getDocs(q);
    const remoteOrders = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));

    // Mescla pedidos remotos (fonte de verdade) com pedidos locais ainda não sincronizados
    const map = new Map();
    localOrders.forEach(o => map.set(String(o.id), o));
    remoteOrders.forEach(o => map.set(String(o.id), o));

    const merged = Array.from(map.values()).sort((a, b) => {
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tb - ta;
    });

    try {
      localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(merged));
    } catch (_) {}

    return merged;
  } catch (err) {
    console.warn('⚠️ Erro ao carregar pedidos do Firestore:', err.message);
    return localOrders;
  }
}

/**
 * Busca todos os pedidos no Firestore para o Painel Admin (com fallback local)
 */
export async function getAllOrdersForAdmin() {
  const localOrders = (() => {
    try {
      return JSON.parse(localStorage.getItem(ORDERS_STORAGE_KEY) || '[]');
    } catch {
      return [];
    }
  })();

  try {
    const snapshot = await getDocs(collection(db, 'orders'));
    const remoteOrders = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));

    const map = new Map();
    localOrders.forEach(o => map.set(String(o.id), o));
    remoteOrders.forEach(o => map.set(String(o.id), o));

    return Array.from(map.values()).sort((a, b) => {
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tb - ta;
    });
  } catch (err) {
    console.warn('⚠️ Erro ao carregar pedidos no Admin:', err.message);
    return localOrders;
  }
}
