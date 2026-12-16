// Descarga en el navegador un archivo (como un .xls generado por el servidor) con el nombre indicado.
export function descargaArchivo(nombre: string, archivo: Blob) {
    const url = URL.createObjectURL(archivo);
    const liga = document.createElement('a');
    liga.href = url;
    liga.download = nombre;
    liga.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
