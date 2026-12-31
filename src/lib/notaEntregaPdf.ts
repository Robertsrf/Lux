import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { cargarImagen } from './descargar';
import { bsDeBcv, formatearBcv, formatearBinance, formatearBs, formatearFecha, formatearMonto, restarCifras, totalDeLineas } from './dinero';
import { nombreConVariante } from './familias';
import { METODOS_PAGO } from './tipos';
import type { MetodoPago } from './tipos';

export type TipoNotaEntrega = 'pedido' | 'venta' | 'revendedor';

interface LineaNotaEntrega {
  nombre: string;
  variante: string | null;
  sku: string;
  foto: string | null;
  cantidad: number;
  lista_bcv: number | null;
  unitario_bcv: number | null;
}

interface AbonoNotaEntrega {
  fecha: string;
  metodo: MetodoPago;
  monto_bs: number;
  monto_usd: number | null;
  monto_bcv: number;
  tasa_bcv: number;
  tasa_venta: number;
  verificado: boolean;
}

export interface NotaEntrega {
  referencia: string;
  fecha: string;
  destinatario: string | null;
  subtotal_lista_bcv: number | null;
  total_bcv: number | null;
  total_bs: number | null;
  extra_bs: number;
  extra_bcv: number | null;
  lineas: LineaNotaEntrega[];
  abonos: AbonoNotaEntrega[];
  abonos_por_verificar_bcv: number;
  pagado_neto_bcv: number;
  devuelto_bcv: number;
  saldo_bcv: number | null;
}

interface FotoNota {
  datos: string;
  ancho: number;
  alto: number;
}

const VERDE = '#1F4045';
const CREMA = '#F6F2EB';
const MARGEN = 14;
const ANCHO = 182;
const porcentaje = new Intl.NumberFormat('es-VE', { maximumFractionDigits: 2, style: 'percent' });
const tasaPorDolar = new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

function montoDeTabla(valor: number | null): string {
  return formatearMonto(valor, valor !== null && valor !== bsDeBcv(valor, 1) ? 4 : 2).replace('−', '-');
}

function descuentoPct(lista: number | null, cobrado: number | null): string {
  if (lista === null || lista <= 0 || cobrado === null || cobrado >= lista) return '—';
  return porcentaje.format(restarCifras(lista, cobrado) / lista);
}

function filasDeResumen(nota: NotaEntrega): string[][] {
  const resumen: string[][] = [['Piezas', String(nota.lineas.reduce((sum, linea) => sum + linea.cantidad, 0))]];
  const neto = nota.lineas.some((linea) => linea.unitario_bcv === null) ? null
    : totalDeLineas(nota.lineas.map((linea) => ({ precio: linea.unitario_bcv, cantidad: linea.cantidad })));
  const lista = nota.subtotal_lista_bcv;

  if (lista !== null) resumen.push(['Subtotal de lista', formatearBcv(lista)]);
  if (lista !== null && neto !== null && neto < lista) {
    const rebaja = restarCifras(bsDeBcv(lista, 1), bsDeBcv(neto, 1));
    resumen.push([`Descuento efectivo (${descuentoPct(lista, neto)})`, `- ${formatearBcv(rebaja)}`]);
  }
  if (neto !== null && (neto !== lista || nota.extra_bs !== 0)) resumen.push(['Subtotal de piezas', formatearBcv(neto)]);
  if (nota.extra_bs !== 0) {
    resumen.push(['Cargo adicional', nota.extra_bcv === null ? formatearBs(nota.extra_bs)
      : `${formatearBcv(nota.extra_bcv)} (${formatearBs(nota.extra_bs)})`]);
  }
  if (neto !== null && nota.total_bcv !== null && nota.extra_bcv !== null) {
    const ajuste = restarCifras(restarCifras(bsDeBcv(nota.total_bcv, 1), bsDeBcv(neto, 1)), bsDeBcv(nota.extra_bcv, 1));
    if (ajuste !== 0) resumen.push([nota.total_bs === null ? 'Ajuste del pedido' : 'Diferencia de conversión',
      `${ajuste < 0 ? '- ' : '+ '}${formatearBcv(Math.abs(ajuste))}`]);
  }
  resumen.push(['Total', nota.total_bcv === null ? nota.total_bs === null ? 'Por confirmar' : formatearBs(nota.total_bs)
    : [formatearBcv(nota.total_bcv), nota.total_bs === null ? null : formatearBs(nota.total_bs)].filter(Boolean).join('\n')]);
  return resumen;
}

function filaDeAbono(abono: AbonoNotaEntrega): string[] {
  const metodo = METODOS_PAGO.find((opcion) => opcion.valor === abono.metodo)?.texto ?? '—';
  const monto = formatearBs(abono.monto_bs);
  const tasa = `BCV ${tasaPorDolar.format(abono.tasa_bcv)}`;
  return [
    formatearFecha(abono.fecha), metodo,
    abono.monto_usd === null ? monto : `${formatearBinance(abono.monto_usd)}\n${monto}`,
    abono.monto_usd === null ? tasa : `${tasa}\nBinance ${tasaPorDolar.format(abono.tasa_venta)}`,
    formatearBcv(abono.monto_bcv), abono.verificado ? 'Verificado' : 'Por verificar',
  ];
}

function tablaDeTotales(doc: jsPDF, startY: number, filas: string[][]) {
  autoTable(doc, {
    startY, margin: { top: 24, left: 84, right: MARGEN, bottom: 18 },
    body: filas, theme: 'plain', pageBreak: 'avoid',
    styles: { fontSize: 10, textColor: VERDE, cellPadding: 2 },
    columnStyles: { 0: { cellWidth: 54 }, 1: { halign: 'right' } },
    didParseCell: ({ row, cell }) => {
      if (row.index === filas.length - 1) {
        cell.styles.fillColor = VERDE;
        cell.styles.textColor = '#FFFFFF';
        cell.styles.fontStyle = 'bold';
      }
    },
  });
}

export function crearNotaEntregaPdf(nota: NotaEntrega, fotos: ReadonlyMap<string, FotoNota | null>) {
  const doc = new jsPDF({ format: 'a4', unit: 'mm', compress: true });
  const finDeTabla = () => (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  doc.setProperties({ title: `Nota de entrega | ${nota.referencia}`, author: 'Lux by Emory' });
  doc.setTextColor(VERDE);
  doc.setFont('helvetica', 'bold').setFontSize(10).text('LUX BY EMORY', MARGEN, 17);
  doc.setFont('times', 'normal').setFontSize(29).text('Nota de entrega', MARGEN, 30);
  doc.setFont('helvetica', 'normal').setFontSize(10);
  doc.text(`${nota.referencia}  ·  ${formatearFecha(nota.fecha)}`, MARGEN, 39);
  const destinatario: string[] = nota.destinatario ? doc.splitTextToSize(`Para ${nota.destinatario}`, ANCHO) : [];
  if (destinatario.length) doc.text(destinatario, MARGEN, 46);

  autoTable(doc, {
    startY: 46 + destinatario.length * 5,
    margin: { top: 24, right: MARGEN, bottom: 18, left: MARGEN },
    tableWidth: ANCHO,
    theme: 'striped',
    rowPageBreak: 'avoid',
    head: [['Foto', 'Pieza', 'Cant.', 'Lista unitaria\n$ BCV', 'Descuento', 'Neto unitario\n$ BCV', 'Importe\n$ BCV']],
    body: nota.lineas.map((linea) => [
      '', `${nombreConVariante(linea.nombre, linea.variante)}\n${linea.sku}`, String(linea.cantidad),
      montoDeTabla(linea.lista_bcv), descuentoPct(linea.lista_bcv, linea.unitario_bcv), montoDeTabla(linea.unitario_bcv),
      montoDeTabla(linea.unitario_bcv === null ? null : totalDeLineas([{ precio: linea.unitario_bcv, cantidad: linea.cantidad }])),
    ]),
    styles: { fontSize: 9, minCellHeight: 17, valign: 'middle', cellPadding: 2, textColor: VERDE },
    headStyles: { fillColor: VERDE, textColor: '#FFFFFF', minCellHeight: 14 },
    alternateRowStyles: { fillColor: CREMA },
    columnStyles: {
      0: { cellWidth: 20 }, 1: { cellWidth: 52 }, 2: { cellWidth: 12, halign: 'right' },
      3: { cellWidth: 23, halign: 'right' }, 4: { cellWidth: 24, halign: 'right' },
      5: { cellWidth: 23, halign: 'right' }, 6: { cellWidth: 28, halign: 'right' },
    },
    didDrawCell: ({ section, row, column, cell }) => {
      if (section !== 'body' || column.index !== 0) return;
      const ruta = nota.lineas[row.index]?.foto;
      const foto = ruta ? fotos.get(ruta) : null;
      if (foto && ruta) {
        const escala = 14 / Math.max(foto.ancho, foto.alto);
        const ancho = foto.ancho * escala;
        const alto = foto.alto * escala;
        doc.addImage(foto.datos, 'JPEG', cell.x + (cell.width - ancho) / 2, cell.y + (cell.height - alto) / 2, ancho, alto, ruta);
      } else {
        doc.setFontSize(7).text('Sin foto', cell.x + cell.width / 2, cell.y + cell.height / 2, { align: 'center' });
      }
    },
  });

  tablaDeTotales(doc, finDeTabla() + 6, filasDeResumen(nota));

  const hayAbonos = nota.abonos.length > 0;
  autoTable(doc, {
    startY: finDeTabla() + 8, margin: { top: 24, left: MARGEN, right: MARGEN, bottom: 18 },
    tableWidth: ANCHO, theme: 'striped', pageBreak: 'avoid', rowPageBreak: 'avoid',
    head: hayAbonos ? [[{ content: 'Abonos', colSpan: 6 }],
      ['Fecha de pago', 'Medio', 'Monto del pago', 'Tasa (Bs por $1)', 'Equivalente BCV', 'Estado']] : [['Abonos']],
    body: hayAbonos ? nota.abonos.map(filaDeAbono) : [['Sin abonos registrados']],
    styles: { fontSize: 9, textColor: VERDE, valign: 'middle', cellPadding: 2 },
    headStyles: { fillColor: VERDE, textColor: '#FFFFFF' },
    alternateRowStyles: { fillColor: CREMA },
    columnStyles: hayAbonos ? {
      0: { cellWidth: 24 }, 1: { cellWidth: 26 }, 2: { cellWidth: 33, halign: 'right' },
      3: { cellWidth: 41, halign: 'right' }, 4: { cellWidth: 29, halign: 'right' }, 5: { cellWidth: 29 },
    } : undefined,
  });

  const saldo: string[][] = [];
  if (nota.devuelto_bcv > 0) saldo.push(['Reintegros', formatearBcv(nota.devuelto_bcv)]);
  saldo.push(['Pago comprobado neto', formatearBcv(nota.pagado_neto_bcv).replace('−', '-')]);
  if (nota.abonos_por_verificar_bcv > 0) saldo.push(['Abonos por verificar', formatearBcv(nota.abonos_por_verificar_bcv)]);
  saldo.push(['Saldo pendiente', nota.saldo_bcv === null ? 'Por confirmar' : formatearBcv(nota.saldo_bcv)]);
  tablaDeTotales(doc, finDeTabla() + 4, saldo);

  const paginas = doc.getNumberOfPages();
  for (let pagina = 1; pagina <= paginas; pagina++) {
    doc.setPage(pagina).setFont('helvetica', 'normal').setFontSize(8).setTextColor(VERDE);
    if (pagina > 1) doc.text(`Nota de entrega  ·  ${nota.referencia}`, MARGEN, 16);
    doc.setDrawColor('#CABDAC').setLineWidth(0.2).line(MARGEN, 282, MARGEN + ANCHO, 282);
    doc.text('Lux by Emory', MARGEN, 287);
    doc.text(`${pagina} / ${paginas}`, MARGEN + ANCHO, 287, { align: 'right' });
  }
  return doc;
}

export async function descargarNotaEntrega(nota: NotaEntrega) {
  const { urlPublicaFoto } = await import('./fotos');
  const rutas = new Set(nota.lineas.flatMap((linea) => linea.foto ? [linea.foto] : []));
  const fotos = new Map<string, FotoNota | null>();
  await Promise.all(Array.from(rutas, async (ruta) => {
    const url = urlPublicaFoto(ruta);
    if (!url) return;
    try {
      const imagen = await cargarImagen(url);
      const escala = Math.min(1, 200 / Math.max(imagen.naturalWidth, imagen.naturalHeight));
      const lienzo = document.createElement('canvas');
      lienzo.width = Math.max(1, Math.round(imagen.naturalWidth * escala));
      lienzo.height = Math.max(1, Math.round(imagen.naturalHeight * escala));
      const ctx = lienzo.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, lienzo.width, lienzo.height);
      ctx.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
      fotos.set(ruta, { datos: lienzo.toDataURL('image/jpeg', 0.8), ancho: lienzo.width, alto: lienzo.height });
    } catch {
      // Un archivo retirado de Storage no impide descargar la nota.
    }
  }));
  const referencia = nota.referencia.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  crearNotaEntregaPdf(nota, fotos).save(`nota-de-entrega-${referencia}.pdf`);
}
