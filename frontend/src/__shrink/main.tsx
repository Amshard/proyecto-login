// TEMPORARY layout-measuring harness (to be deleted).
import './fakeApi';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { AuthContext } from '../context/useAuth';
import '../index.css';
import App from '../App';

window.alert = () => {};
window.confirm = () => false;
window.prompt = () => null;
const css = new URLSearchParams(location.search).get('css');
if (css) { const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st); }
const route = new URLSearchParams(location.search).get('r') ?? '/catalogos/permanencias';
const user = {
    id_usuario: 'ADMIN', nombre: 'ADMINISTRADOR', must_change_password: false, fecha_modif: null,
    rol_vigente: { id_rol_anual: 4, nombre_rol: 'CUARTO ROL', meses_q_califica: 'ABR-MAY-JUN', fecha_ini: '2026-08-30T00:00:00', fecha_fin: '2026-11-28T00:00:00', estatus_roldescansos: 'ROLADO' },
};
const noop = async () => user;
createRoot(document.getElementById('root')!).render(
    <MemoryRouter initialEntries={[route]}>
        <AuthContext.Provider value={{ user, loading: false, login: noop, logout: async () => {}, refreshUser: noop }}>
            <App />
        </AuthContext.Provider>
    </MemoryRouter>
);

const desc = (el: Element) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : ''}`;
setTimeout(() => {
    const vw = document.documentElement.clientWidth;
    const out: string[] = [`vw=${vw} docScroll=${document.documentElement.scrollWidth} rootScroll=${document.getElementById('root')!.scrollWidth}`];
    const scrolls = (el: Element | null): boolean => {
        for (; el && el !== document.body; el = el.parentElement) {
            const o = getComputedStyle(el).overflowX;
            if (o === 'auto' || o === 'scroll') return true;
        }
        return false;
    };
    document.querySelectorAll('#root *').forEach((el) => {
        const p = el.parentElement;
        if (!p || scrolls(p)) return;
        const r = el.getBoundingClientRect(), pr = p.getBoundingClientRect();
        if (r.width === 0) return;
        if (r.right > pr.right + 1 || r.right > vw + 1) {
            if (getComputedStyle(el).position === 'fixed') return;
            out.push(`OUT ${desc(el)} w=${Math.round(r.width)} right=${Math.round(r.right)} parent=${desc(p)} pright=${Math.round(pr.right)}`);
        }
    });
    document.querySelectorAll('#root *').forEach((el) => {
        const cs = getComputedStyle(el);
        if (cs.overflowX === 'hidden' && el.scrollWidth > el.clientWidth + 1 && cs.textOverflow !== 'ellipsis')
            out.push(`CUT ${desc(el)} scroll=${el.scrollWidth} client=${el.clientWidth}`);
    });
    let h = 0;
    document.querySelectorAll('#root *').forEach((el) => {
        const r = el.getBoundingClientRect();
        for (const v of [r.left, r.top, r.width, r.height]) h = (h * 31 + Math.round(v)) % 1000000007;
    });
    out.splice(1, 0, `layout=${h}`);
    const pre = document.createElement('pre');
    pre.id = 'shrink-result';
    pre.textContent = out.slice(0, 40).join('\n');
    document.body.appendChild(pre);
}, 2500);
