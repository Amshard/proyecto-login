/* Navegación entre cajas de texto con el teclado. Se instala una sola vez para toda la aplicación.
   - Enter pasa a la siguiente caja, como Tab; en la última caja de un catálogo pulsa Guardar o Modificar.
   - Flecha derecha / izquierda pasan a la caja siguiente / anterior, pero solo con el cursor al final / al inicio
     del texto, para que sigan moviéndose dentro del texto mientras se escribe. Flecha arriba / abajo no navegan
     entre cajas: se usan en las listas de opciones.
   Si la caja ya maneja la tecla por su cuenta (llama preventDefault), no se hace nada. */

// Tipos de <input> en los que se escribe; casillas, radios y botones conservan sus teclas normales.
const TIPOS_TEXTO = ['text', 'password', 'number', 'date', 'email', 'search', 'tel', 'url'];

// En fechas y números las flechas cambian el valor, así que ahí no se usan para navegar.
const FLECHAS_PROPIAS = ['date', 'number'];

const esCajaTexto = (el: Element | null): el is HTMLInputElement =>
    el instanceof HTMLInputElement && TIPOS_TEXTO.includes(el.type);

// Cajas a las que se puede saltar: visibles, habilitadas y que se pueden llenar. Las de solo lectura se saltan,
// salvo las que se llenan eligiendo de su lista.
const esDestino = (el: HTMLElement) =>
    !(el as HTMLInputElement).disabled &&
    el.tabIndex >= 0 &&
    el.getClientRects().length > 0 &&
    (!(el as HTMLInputElement).readOnly || el.classList.contains('stc-field-select-only'));

// Cajas entre las que se navega, en orden: las del mismo formulario o grupo de un catálogo; fuera de ellos,
// las de toda la página.
const cajasJuntoA = (actual: HTMLInputElement, contenedor: ParentNode) =>
    Array.from(contenedor.querySelectorAll<HTMLElement>('input, select, textarea')).filter(
        (el) => el === actual || ((esCajaTexto(el) || !(el instanceof HTMLInputElement)) && esDestino(el)),
    );

const enfoca = (caja: HTMLElement) => {
    caja.focus();
    if (esCajaTexto(caja) && !FLECHAS_PROPIAS.includes(caja.type)) caja.select();
};

// ¿El cursor está en la orilla del texto hacia donde apunta la flecha? Con todo el texto seleccionado
// (como queda al llegar a una caja) también cuenta.
const enLaOrilla = (caja: HTMLInputElement, haciaAdelante: boolean) => {
    const { selectionStart: ini, selectionEnd: fin, value } = caja;
    if (ini === null || fin === null) return true;
    if (ini === 0 && fin === value.length) return true;
    return haciaAdelante ? ini === value.length : fin === 0;
};

const PASOS: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };

document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
    const actual = e.target as Element;
    if (!esCajaTexto(actual)) return;
    const form = actual.closest('form');
    const grupo = actual.closest('[data-enter-grupo]');
    const contenedor = form ?? grupo ?? document;

    if (e.key === 'Enter') {
        const cajas = cajasJuntoA(actual, contenedor);
        const siguiente = cajas[cajas.indexOf(actual) + 1];
        if (!siguiente) {
            // En la última caja de un formulario, Enter lo envía como siempre (p. ej. Entrar en el login).
            if (form) return;
            e.preventDefault();
            // En la última caja de un catálogo, Enter pulsa Guardar o Modificar (el que esté a la vista).
            if (grupo) document.querySelector<HTMLButtonElement>('[data-enter-guarda]:not(:disabled)')?.click();
            return;
        }
        e.preventDefault();
        enfoca(siguiente);
        return;
    }

    const paso = PASOS[e.key];
    if (!paso || FLECHAS_PROPIAS.includes(actual.type)) return;
    if (!enLaOrilla(actual, paso > 0)) return;
    const cajas = cajasJuntoA(actual, contenedor);
    const destino = cajas[cajas.indexOf(actual) + paso];
    // En la primera o la última caja la flecha no hace nada.
    if (!destino) return;
    e.preventDefault();
    enfoca(destino);
});
