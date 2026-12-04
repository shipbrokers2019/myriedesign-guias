// Sincronización en la nube con Firebase (Auth + Cloud Firestore)
// Expone window.NubeMyriedesign para integrarse con app.js sin requerir bundler.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import {
    getAuth,
    GoogleAuthProvider,
    signInWithPopup,
    signInWithRedirect,
    getRedirectResult,
    signOut,
    onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';
import {
    initializeFirestore,
    getFirestore,
    persistentLocalCache,
    persistentMultipleTabManager,
    collection,
    doc,
    getDoc,
    getDocs,
    setDoc,
    deleteDoc,
    writeBatch,
    onSnapshot
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';

const FIREBASE_CONFIG = {
    apiKey: 'AIzaSyCfH1Vp2crhY9OML0tjA3UxOy2zUp1jczk',
    authDomain: 'myriedesign-guias.firebaseapp.com',
    projectId: 'myriedesign-guias',
    storageBucket: 'myriedesign-guias.firebasestorage.app',
    messagingSenderId: '166160136715',
    appId: '1:166160136715:web:01d9582d537aab156f650e'
};

const MAX_FOTO_DATAURL_CHARS = 900000;

// Espacio compartido entre cuentas autorizadas de Myriedesign
const SHARED_WORKSPACE_UID = '7U0i5I7msHNaQCTgiEj2UAI1xL52';
const TEAM_UIDS = new Set([
    '7U0i5I7msHNaQCTgiEj2UAI1xL52', // shipbrokers2019@gmail.com
    '8xsjTQeie9UFXo8o1kHs8SUL9oh1'  // myriedmarval1@gmail.com
]);
const TEAM_EMAILS = new Set([
    'shipbrokers2019@gmail.com',
    'myriedmarval1@gmail.com'
]);

function obtenerWorkspaceUid(user = usuarioActual) {
    if (!user) return '';
    const correo = String(user.email || '').trim().toLowerCase();
    if (TEAM_UIDS.has(user.uid) || TEAM_EMAILS.has(correo)) {
        return SHARED_WORKSPACE_UID;
    }
    return user.uid;
}

const app = initializeApp(FIREBASE_CONFIG);
const auth = getAuth(app);

let db;
try {
    db = initializeFirestore(app, {
        localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager()
        })
    });
} catch (_) {
    db = getFirestore(app);
}

let usuarioActual = null;
let unsubEnvios = null;
let ultimosEnvios = null;
let ultimosEnviosMeta = null;
let listenersCambioUsuario = [];
let listenersEnvios = [];
let listenersEstado = [];
let estadoSync = 'idle'; // idle | syncing | synced | offline | error

function emitirEstado(nuevoEstado, detalle = '') {
    estadoSync = nuevoEstado;
    listenersEstado.forEach((fn) => {
        try {
            fn(nuevoEstado, detalle);
        } catch (_) {}
    });
}

function sanitizarEnvioParaNube(item) {
    if (!item || typeof item !== 'object') return null;
    const idNum = Number(item.id);
    if (!Number.isFinite(idNum)) return null;
    return {
        id: idNum,
        fecha: String(item.fecha || '').slice(0, 30),
        fechaISO: String(item.fechaISO || '').slice(0, 10),
        hora: String(item.hora || '00:00').slice(0, 30),
        empresa: String(item.empresa || 'MRW').slice(0, 50),
        nombre: String(item.nombre || 'Cliente').slice(0, 200),
        telefonoWA: String(item.telefonoWA || '').slice(0, 30),
        numeroGuia: String(item.numeroGuia || '').slice(0, 100),
        mensaje: String(item.mensaje || '').slice(0, 5000),
        tieneFoto: Boolean(item.tieneFoto),
        updatedAt: Number.isFinite(Number(item.updatedAt)) ? Number(item.updatedAt) : Date.now()
    };
}

function detenerSuscripcionEnvios() {
    if (typeof unsubEnvios === 'function') {
        unsubEnvios();
        unsubEnvios = null;
    }
}

function iniciarSuscripcionEnvios(uid) {
    detenerSuscripcionEnvios();
    emitirEstado('syncing');
    const refCol = collection(db, 'users', uid, 'envios');
    unsubEnvios = onSnapshot(
        refCol,
        (snapshot) => {
            const lista = [];
            snapshot.forEach((docSnap) => {
                const data = docSnap.data();
                if (data && typeof data === 'object') {
                    lista.push(data);
                }
            });
            lista.sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));
            const desdeCache = snapshot.metadata && snapshot.metadata.fromCache && !navigator.onLine;
            emitirEstado(desdeCache ? 'offline' : 'synced');
            ultimosEnvios = lista;
            ultimosEnviosMeta = { fromCache: Boolean(snapshot.metadata && snapshot.metadata.fromCache) };
            listenersEnvios.forEach((fn) => {
                try {
                    fn(ultimosEnvios, ultimosEnviosMeta);
                } catch (_) {}
            });
        },
        (err) => {
            console.error('Error escuchando envíos en Firestore:', err);
            emitirEstado('error', err && err.code ? err.code : 'Error de sincronización');
        }
    );
}

// Procesar resultado si el usuario volvió de un flujo redirect en móvil
getRedirectResult(auth).catch((err) => {
    if (err && err.code) {
        console.warn('Redirect sign-in:', err.code, err.message);
    }
});

onAuthStateChanged(auth, (user) => {
    usuarioActual = user || null;
    ultimosEnvios = null;
    ultimosEnviosMeta = null;
    if (usuarioActual) {
        iniciarSuscripcionEnvios(obtenerWorkspaceUid(usuarioActual));
    } else {
        detenerSuscripcionEnvios();
        emitirEstado('idle');
    }
    listenersCambioUsuario.forEach((fn) => {
        try {
            fn(usuarioActual);
        } catch (_) {}
    });
});

window.addEventListener('online', () => {
    if (usuarioActual) emitirEstado('synced');
});

window.addEventListener('offline', () => {
    if (usuarioActual) emitirEstado('offline');
});

const NubeMyriedesign = {
    obtenerUsuario() {
        return usuarioActual;
    },

    obtenerEstado() {
        return estadoSync;
    },

    alCambiarUsuario(cb) {
        if (typeof cb === 'function') {
            listenersCambioUsuario.push(cb);
            cb(usuarioActual);
        }
    },

    alRecibirEnvios(cb) {
        if (typeof cb === 'function') {
            listenersEnvios.push(cb);
            if (ultimosEnvios !== null) {
                try {
                    cb(ultimosEnvios, ultimosEnviosMeta || { fromCache: false });
                } catch (_) {}
            }
        }
    },

    alCambiarEstado(cb) {
        if (typeof cb === 'function') {
            listenersEstado.push(cb);
            cb(estadoSync, '');
        }
    },

    async iniciarSesionGoogle() {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        try {
            const res = await signInWithPopup(auth, provider);
            return { ok: true, user: res.user };
        } catch (err) {
            const code = err && err.code ? err.code : '';
            if (
                code === 'auth/popup-blocked' ||
                code === 'auth/operation-not-supported-in-this-environment'
            ) {
                await signInWithRedirect(auth, provider);
                return { ok: true, redirect: true };
            }
            if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
                return { ok: false, cancelled: true, code };
            }
            console.error('Error iniciando sesión con Google:', err);
            return { ok: false, code, message: err && err.message ? err.message : 'Error de acceso' };
        }
    },

    async cerrarSesion() {
        detenerSuscripcionEnvios();
        await signOut(auth);
    },

    async guardarEnvio(item) {
        if (!usuarioActual) return false;
        const limpio = sanitizarEnvioParaNube(item);
        if (!limpio) return false;
        try {
            emitirEstado('syncing');
            await setDoc(doc(db, 'users', obtenerWorkspaceUid(), 'envios', String(limpio.id)), limpio);
            emitirEstado(navigator.onLine ? 'synced' : 'offline');
            return true;
        } catch (err) {
            console.error('Error guardando envío en Firestore:', err);
            emitirEstado('error', err && err.code ? err.code : '');
            return false;
        }
    },

    async guardarVariosEnvios(items) {
        if (!usuarioActual || !Array.isArray(items) || items.length === 0) return false;
        const limpios = items.map(sanitizarEnvioParaNube).filter(Boolean);
        if (limpios.length === 0) return false;
        try {
            emitirEstado('syncing');
            // Firestore writeBatch admite hasta 500 operaciones por lote
            for (let i = 0; i < limpios.length; i += 400) {
                const batch = writeBatch(db);
                limpios.slice(i, i + 400).forEach((item) => {
                    const ref = doc(db, 'users', obtenerWorkspaceUid(), 'envios', String(item.id));
                    batch.set(ref, item);
                });
                await batch.commit();
            }
            emitirEstado(navigator.onLine ? 'synced' : 'offline');
            return true;
        } catch (err) {
            console.error('Error guardando lote de envíos en Firestore:', err);
            emitirEstado('error', err && err.code ? err.code : '');
            return false;
        }
    },

    async eliminarEnvio(id) {
        if (!usuarioActual || id === null || id === undefined) return false;
        try {
            await deleteDoc(doc(db, 'users', obtenerWorkspaceUid(), 'envios', String(id)));
            return true;
        } catch (err) {
            console.error('Error eliminando envío en Firestore:', err);
            return false;
        }
    },

    async eliminarVariosEnvios(ids) {
        if (!usuarioActual || !Array.isArray(ids) || ids.length === 0) return false;
        try {
            for (let i = 0; i < ids.length; i += 400) {
                const batch = writeBatch(db);
                ids.slice(i, i + 400).forEach((id) => {
                    batch.delete(doc(db, 'users', obtenerWorkspaceUid(), 'envios', String(id)));
                });
                await batch.commit();
            }
            return true;
        } catch (err) {
            console.error('Error eliminando lote de envíos en Firestore:', err);
            return false;
        }
    },

    async limpiarTodosEnvios() {
        if (!usuarioActual) return false;
        try {
            const snap = await getDocs(collection(db, 'users', obtenerWorkspaceUid(), 'envios'));
            const ids = snap.docs.map((d) => d.id);
            if (ids.length > 0) {
                await this.eliminarVariosEnvios(ids);
            }
            const snapFotos = await getDocs(collection(db, 'users', obtenerWorkspaceUid(), 'fotos'));
            const idsFotos = snapFotos.docs.map((d) => d.id);
            if (idsFotos.length > 0) {
                await this.eliminarVariasFotos(idsFotos);
            }
            return true;
        } catch (err) {
            console.error('Error limpiando historial en Firestore:', err);
            return false;
        }
    },

    async guardarFoto(id, dataUrl) {
        if (!usuarioActual || !dataUrl || id === null || id === undefined) return false;
        if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return false;
        if (dataUrl.length > MAX_FOTO_DATAURL_CHARS) {
            console.warn('Foto demasiado grande para Firestore, se omite subida a la nube.');
            return false;
        }
        try {
            await setDoc(doc(db, 'users', obtenerWorkspaceUid(), 'fotos', String(id)), {
                id: Number(id),
                dataUrl,
                guardadoEn: Date.now()
            });
            return true;
        } catch (err) {
            console.error('Error guardando foto en Firestore:', err);
            return false;
        }
    },

    async obtenerFoto(id) {
        if (!usuarioActual || id === null || id === undefined) return '';
        try {
            const snap = await getDoc(doc(db, 'users', obtenerWorkspaceUid(), 'fotos', String(id)));
            if (!snap.exists()) return '';
            const data = snap.data();
            return data && typeof data.dataUrl === 'string' ? data.dataUrl : '';
        } catch (err) {
            console.error('Error obteniendo foto desde Firestore:', err);
            return '';
        }
    },

    async obtenerTodasFotos() {
        if (!usuarioActual) return {};
        try {
            const snap = await getDocs(collection(db, 'users', obtenerWorkspaceUid(), 'fotos'));
            const mapa = {};
            snap.forEach((d) => {
                const data = d.data();
                if (data && typeof data.dataUrl === 'string') {
                    mapa[String(d.id)] = data.dataUrl;
                }
            });
            return mapa;
        } catch (err) {
            console.error('Error obteniendo todas las fotos desde Firestore:', err);
            return {};
        }
    },

    async eliminarFoto(id) {
        if (!usuarioActual || id === null || id === undefined) return false;
        try {
            await deleteDoc(doc(db, 'users', obtenerWorkspaceUid(), 'fotos', String(id)));
            return true;
        } catch (err) {
            console.error('Error eliminando foto en Firestore:', err);
            return false;
        }
    },

    async eliminarVariasFotos(ids) {
        if (!usuarioActual || !Array.isArray(ids) || ids.length === 0) return false;
        try {
            for (let i = 0; i < ids.length; i += 400) {
                const batch = writeBatch(db);
                ids.slice(i, i + 400).forEach((id) => {
                    batch.delete(doc(db, 'users', obtenerWorkspaceUid(), 'fotos', String(id)));
                });
                await batch.commit();
            }
            return true;
        } catch (err) {
            console.error('Error eliminando lote de fotos en Firestore:', err);
            return false;
        }
    },

    async guardarAjustes({ telefonoPropio, plantilla }) {
        if (!usuarioActual) return false;
        try {
            await setDoc(doc(db, 'users', obtenerWorkspaceUid(), 'ajustes', 'config'), {
                telefonoPropio: String(telefonoPropio || '').slice(0, 30),
                plantilla: String(plantilla || '').slice(0, 5000),
                updatedAt: Date.now()
            });
            return true;
        } catch (err) {
            console.error('Error guardando ajustes en Firestore:', err);
            return false;
        }
    },

    async obtenerAjustes() {
        if (!usuarioActual) return null;
        try {
            const snap = await getDoc(doc(db, 'users', obtenerWorkspaceUid(), 'ajustes', 'config'));
            return snap.exists() ? snap.data() : null;
        } catch (err) {
            console.error('Error leyendo ajustes desde Firestore:', err);
            return null;
        }
    }
};

window.NubeMyriedesign = NubeMyriedesign;
window.dispatchEvent(new CustomEvent('nube-myriedesign-lista'));
