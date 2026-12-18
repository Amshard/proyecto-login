import { useEffect, useState } from 'react';
import { apiErrorMessage } from '../../api/catalogos';
import CatalogoLayout from '../../components/CatalogoLayout';
import { RadioOption, SideButtons } from '../Procesos/ProcesoControls';
import { useSinLugaresOcupados } from '../Procesos/useLugaresOcupados';
import '../Procesos/Procesos.css';
import './AExcel.css';

export interface CampoExcel {
    label: string;
    digitos: number;
}

export interface OpcionExcel {
    label: string;
    campos?: CampoExcel[];
    titulo?: string;
    boton?: string;
}

const ANIO: CampoExcel = { label: 'Año', digitos: 4 };

interface AExcelPageProps {
    opcion: string;
    anio?: boolean;
    opciones?: OpcionExcel[];
    /** Shows the occupied rol_taquilla places in Registros instead of 0. */
    lugares?: boolean;
    /** Trae el número que se muestra en Registros, en lugar del de `lugares`. */
    getRegistros?: () => Promise<number>;
    /** Genera el Excel de la opción elegida con lo capturado en sus campos; regresa el texto para Mensaje. */
    onGenera?: (valores: string[], elegida: number) => Promise<string>;
    /** Sin botón Genera en Excel: al elegir la opción se hace esta pregunta y, si se acepta, se genera el archivo. */
    preguntaAlElegir?: string;
    /** Con una sola opción, pone sus campos centrados arriba del botón de opción en lugar de a su izquierda. */
    apilado?: boolean;
}

export default function AExcelPage({
    opcion,
    anio = true,
    opciones,
    lugares = false,
    getRegistros,
    onGenera,
    preguntaAlElegir,
    apilado = false,
}: AExcelPageProps) {
    const lista = opciones ?? [{ label: opcion, campos: anio ? [ANIO] : [] }];
    const [elegida, setElegida] = useState<number | null>(null);
    const [valores, setValores] = useState<Record<string, string>>({});
    const [mensaje, setMensaje] = useState('');
    const [ocupados] = useSinLugaresOcupados();
    const [registros, setRegistros] = useState(0);

    useEffect(() => {
        getRegistros?.().then(setRegistros).catch(() => {});
    }, [getRegistros]);

    const genera = async (elegida: number | null, pregunta?: string) => {
        if (elegida === null || !onGenera) return;
        const campos = lista[elegida].campos ?? [];
        const capturados = campos.map((_, j) => valores[`${elegida}-${j}`] ?? '');
        const falta = campos.findIndex((c, j) => capturados[j].length !== c.digitos);
        if (falta >= 0) {
            window.alert(`Debe capturar el campo ${campos[falta].label} (${campos[falta].digitos} dígitos).`);
            return;
        }
        if (pregunta && !window.confirm(pregunta)) return;
        setMensaje('Generando...');
        try {
            setMensaje(await onGenera(capturados, elegida));
        } catch (error) {
            setMensaje('');
            window.alert(apiErrorMessage(error, 'No se pudo generar el Excel.'));
        }
    };

    const campo = (c: CampoExcel, i: number, j: number) => {
        const key = `${i}-${j}`;
        return (
            <label key={key} className="stc-aexcel-campo">
                {c.label && <span className="stc-field-label">{c.label}</span>}
                <input
                    className="stc-field-input stc-aexcel-input"
                    inputMode="numeric"
                    maxLength={c.digitos}
                    value={valores[key] ?? ''}
                    onChange={(e) => setValores((prev) => ({ ...prev, [key]: e.target.value.replace(/\D/g, '') }))}
                />
            </label>
        );
    };

    // Con preguntaAlElegir, la opción queda marcada mientras se revisan los campos, se pregunta y se genera; al final
    // se desmarca para poder elegirla otra vez.
    const generaAlElegir = async (i: number) => {
        await genera(i, preguntaAlElegir);
        setElegida(null);
    };

    const elige = (i: number) => {
        setElegida(i);
        // Se espera a que se pinte la opción marcada antes de mostrar la pregunta.
        if (preguntaAlElegir) setTimeout(() => void generaAlElegir(i), 0);
    };

    const radio = (op: OpcionExcel, i: number) => (
        <RadioOption key={op.label} label={op.label} checked={elegida === i} onCheck={() => elige(i)} />
    );

    return (
        <CatalogoLayout
            tabLabel={opcion.toUpperCase()}
            hideTabs
            pageClassName="stc-para-calificacion"
            statusLabel="Menú A Excel"
            count={getRegistros ? registros : lugares ? ocupados : 0}
            // Ya no hay botón Genera en Excel: solo se muestra el botón propio de una opción (como Ver Reporte).
            actions={
                elegida !== null &&
                !preguntaAlElegir &&
                lista[elegida].boton && (
                    <SideButtons buttons={[{ label: lista[elegida].boton, onClick: () => void genera(elegida) }]} />
                )
            }
        >
            <fieldset className="stc-report-options stc-rol-options stc-rol-options-wide">
                <legend className="stc-report-options-title">A Excel</legend>
                {lista.length > 1 ? (
                    <>
                        <div className="stc-aexcel-fila stc-aexcel-radios">{lista.map(radio)}</div>
                        <div className="stc-aexcel-fila">
                            {lista.map((op, i) =>
                                op.campos?.length ? (
                                    <div key={op.label} className="stc-aexcel-grupo">
                                        {op.titulo && <span className="stc-field-label">{op.titulo}</span>}
                                        <div className="stc-aexcel-campos">{op.campos.map((c, j) => campo(c, i, j))}</div>
                                    </div>
                                ) : null
                            )}
                        </div>
                    </>
                ) : (
                    lista.map((op, i) => (
                        <div key={op.label} className={`stc-aexcel-fila${apilado ? ' stc-aexcel-apilada' : ''}`}>
                            {op.campos?.map((c, j) => campo(c, i, j))}
                            {radio(op, i)}
                        </div>
                    ))
                )}
                <input
                    className="stc-field-input stc-aexcel-ancho"
                    aria-label="Mensaje"
                    readOnly
                    tabIndex={-1}
                    value={mensaje}
                />
            </fieldset>
        </CatalogoLayout>
    );
}
