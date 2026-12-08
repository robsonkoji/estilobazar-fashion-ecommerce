import { 
  signInWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged 
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from './firebase.js';

let currentUser = null;

onAuthStateChanged(auth, (user) => {
  currentUser = user;
  if (!user) {
    sessionStorage.removeItem('estilobazar_admin_session');
  }
  window.dispatchEvent(new CustomEvent('admin-auth-changed', { detail: user }));
});

export function getCurrentUser() {
  return currentUser || auth.currentUser;
}

export function isAuthenticated() {
  return sessionStorage.getItem('estilobazar_admin_session') === 'true' && !!(currentUser || auth.currentUser);
}

export async function loginAdmin(email, password) {
  try {
    const credential = await signInWithEmailAndPassword(auth, email, password);
    const uid = credential.user.uid;

    // Impede que contas comuns de clientes acessem o Painel Admin
    try {
      const custSnap = await getDoc(doc(db, 'customers', uid));
      if (custSnap.exists() && custSnap.data()?.role === 'customer' && !custSnap.data()?.isAdmin) {
        await signOut(auth);
        currentUser = null;
        sessionStorage.removeItem('estilobazar_admin_session');
        return { success: false, error: 'Esta conta é de cliente e não possui acesso administrativo.' };
      }
    } catch (_) {}

    currentUser = credential.user;
    sessionStorage.setItem('estilobazar_admin_session', 'true');
    return { success: true, user: credential.user };
  } catch (error) {
    console.error('Erro no login admin:', error);
    let message = 'Falha ao autenticar. Verifique o e-mail e a senha.';
    if (error.code === 'auth/invalid-credential' || error.code === 'auth/wrong-password' || error.code === 'auth/user-not-found') {
      message = 'E-mail ou senha incorretos.';
    } else if (error.code === 'auth/too-many-requests') {
      message = 'Muitas tentativas incorretas. Tente novamente mais tarde.';
    }
    return { success: false, error: message };
  }
}

export async function logoutAdmin() {
  try {
    sessionStorage.removeItem('estilobazar_admin_session');
    sessionStorage.removeItem('estilobazar_preview_mode');
    await signOut(auth);
    currentUser = null;
    window.dispatchEvent(new CustomEvent('admin-auth-changed', { detail: null }));
    return { success: true };
  } catch (error) {
    console.error('Erro no logout admin:', error);
    sessionStorage.removeItem('estilobazar_admin_session');
    sessionStorage.removeItem('estilobazar_preview_mode');
    currentUser = null;
    window.dispatchEvent(new CustomEvent('admin-auth-changed', { detail: null }));
    return { success: false, error: error.message };
  }
}
