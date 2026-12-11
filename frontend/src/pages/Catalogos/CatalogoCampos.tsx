import type { ReactNode } from 'react';
import { ManualFields, type ManualFieldConfig } from '../../components/ManualField';
import { sameHeight } from '../Procesos/procesoFields';
import { fieldLines } from './useCatalogo';
import './Catalogos.css';

/* Recuadros de campos de las páginas de catálogo. */

/* Lo común a todos los recuadros: los campos, sus valores, qué hacer al cambiar uno y lockValues
   para que los valores no se puedan cambiar. */
interface CamposProps<T extends string> {
    fields: ManualFieldConfig<T>[];
    form: Record<T, string>;
    onChange: (key: T, value: string) => void;
    lockValues?: boolean;
}

/* completo: el recuadro ocupa todo el ancho (si no, es angosto como la tabla).
   porLinea: los campos se separan en líneas según breakAfter.
   titulo: el recuadro lleva un título arriba. */
interface CamposOutlineProps<T extends string> extends CamposProps<T> {
    completo?: boolean;
    porLinea?: boolean;
    titulo?: string;
}

// Recuadro con los campos de un catálogo, todos de la misma altura.
export function CamposOutline<T extends string>({ fields, completo, porLinea, titulo, ...props }: CamposOutlineProps<T>) {
    const angosto = completo ? '' : ' stc-campos-narrow';
    const lineas = (porLinea ? fieldLines(fields) : [fields]).map((linea) => (
        <ManualFields
            key={linea[0].key}
            {...props}
            className={`stc-campos-outline${titulo ? '' : angosto}`}
            fields={linea.map(sameHeight)}
        />
    ));

    return (
        <div className="stc-manual-fields">
            {titulo ? (
                <fieldset className={`stc-campos-titulado${angosto}`}>
                    <legend className="stc-report-options-title">{titulo}</legend>
                    {lineas}
                </fieldset>
            ) : (
                lineas
            )}
        </div>
    );
}

// Recuadro con varias filas de campos, una debajo de otra.
export function CamposStack({ children }: { children: ReactNode }) {
    return (
        <div className="stc-manual-fields">
            <div className="stc-campos-outline stc-campos-stack">{children}</div>
        </div>
    );
}

// rol: fila de los datos del rol; oculto: la fila conserva su espacio pero no se ve.
interface CamposFilaProps<T extends string> extends CamposProps<T> {
    rol?: boolean;
    oculto?: boolean;
}

// Una fila de campos, todos de la misma altura.
export function CamposFila<T extends string>({ fields, rol, oculto, ...props }: CamposFilaProps<T>) {
    const className = ['stc-manual-fields', rol && 'stc-rol-fields', oculto && 'stc-rol-fields-hidden'].filter(Boolean).join(' ');
    return <ManualFields {...props} className={className} fields={fields.map(sameHeight)} />;
}
