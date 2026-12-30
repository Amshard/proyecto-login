// Descarga en el navegador un archivo (como un .xls generado por el servidor) con el nombre indicado.
export function descargaArchivo(nombre: string, archivo: Blob) {
    const url = URL.createObjectURL(archivo);
    const liga = document.createElement('a');
    liga.href = url;
    liga.download = nombre;
    liga.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* Descarga el archivo que generó el servidor con el nombre que él le dio (o `nombrePorOmision` si no llegó) y regresa
   el texto para el Mensaje, como "Se generó el archivo Calificaciones.xls". */
export async function descargaDelServidor(
    pedido: Promise<{ archivo: Blob; nombre: string }>,
    nombrePorOmision: string,
    aviso = 'Se generó el archivo'
) {
    const { archivo, nombre } = await pedido;
    const nombreArchivo = nombre || nombrePorOmision;
    descargaArchivo(nombreArchivo, archivo);
    return `${aviso} ${nombreArchivo}`;
}
