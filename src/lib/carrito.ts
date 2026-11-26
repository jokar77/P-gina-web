/**
 * Carrito del lado del cliente.
 *
 * No cobra nada: reúne el pedido y lo entrega escrito por WhatsApp, que es donde se
 * acuerda el pago. Ver PRODUCT.md → Restricciones.
 *
 * Persiste en localStorage para sobrevivir a la navegación entre páginas (cada pieza
 * tiene página propia). Si el navegador lo bloquea —modo privado, cookies desactivadas—
 * el carrito sigue funcionando dentro de la misma página y se pierde al cambiar de una a
 * otra, que es la degradación aceptable.
 */

const CLAVE = 'sakina.carrito.v1';

export interface Linea {
  /** Único por línea. Para una pieza del catálogo es su slug: no se puede pedir dos veces. */
  id: string;
  nombre: string;
  precio: number;
  /** Segunda línea en el resumen: medidas, material o los extras de un encargo. */
  detalle?: string;
  /** Ruta de la ficha, para volver a ella desde el carrito. */
  url?: string;
  /** Las piezas por encargo llevan precio orientativo, no cerrado. */
  orientativo?: boolean;
  /**
   * Una pregunta, no una compra: las piezas del archivo no están a la venta y no tienen
   * precio. Suman 0 al total y se escriben como «a consultar», porque poner 0 € sería
   * decir que son gratis.
   */
  consultar?: boolean;
  /**
   * Pieza en oferta: las líneas con el mismo valor cuentan juntas, aunque sean piezas,
   * colores o formatos distintos. «accesorios» es un 3x2 (de cada tres, la más barata
   * sale gratis); «bolsos», el 2x1 del Black Friday (de cada dos, la más barata gratis).
   * Ver `CADA_CUANTAS`. El nombre del campo se queda como está para no romper los
   * pedidos que ya hay guardados en el navegador de la gente.
   */
  tresPorDos?: string;
}

let memoria: Linea[] = [];
let usaAlmacen = true;

function leerAlmacen(): Linea[] {
  try {
    const bruto = localStorage.getItem(CLAVE);
    if (!bruto) return [];
    const datos = JSON.parse(bruto);
    if (!Array.isArray(datos)) return [];
    return datos.filter(
      (l): l is Linea =>
        !!l && typeof l.id === 'string' && typeof l.nombre === 'string' && typeof l.precio === 'number'
    );
  } catch {
    usaAlmacen = false;
    return [];
  }
}

function escribirAlmacen(lineas: Linea[]) {
  if (!usaAlmacen) return;
  try {
    localStorage.setItem(CLAVE, JSON.stringify(lineas));
  } catch {
    usaAlmacen = false;
  }
}

memoria = typeof localStorage !== 'undefined' ? leerAlmacen() : [];

const oyentes = new Set<(lineas: Linea[]) => void>();

function avisar() {
  for (const oyente of oyentes) oyente(memoria);
}

export const leer = (): Linea[] => memoria.slice();

export const contiene = (id: string) => memoria.some((l) => l.id === id);

export const total = () => memoria.reduce((suma, l) => suma + l.precio, 0);

/** ¿Hay ya algún accesorio en el pedido? (de la tienda o diseñado a medida) */
export const llevaAccesorios = () =>
  memoria.some((l) => l.id.startsWith('accesorio-') || l.tresPorDos === 'accesorios');

/** De cada cuántas piezas de un grupo sale una gratis. Sin entrada, 3 (un 3x2). */
const CADA_CUANTAS: Record<string, number> = { bolsos: 2 };
export const cadaCuantas = (grupo: string) => CADA_CUANTAS[grupo] ?? 3;

/** Cómo se llama la oferta de un grupo: «2x1», «3x2»… */
export const nombreOferta = (grupo: string) => `${cadaCuantas(grupo)}x${cadaCuantas(grupo) - 1}`;

/** Cuántas líneas del pedido entran ya en una misma oferta. */
export const cuantasTresPorDos = (grupo: string) =>
  memoria.filter((l) => l.tresPorDos === grupo).length;

/** Lo que se ahorra en cada oferta: de cada N del mismo grupo, las más baratas. */
const ahorros = () => {
  const grupos = new Map<string, number[]>();
  for (const l of memoria) {
    if (!l.tresPorDos || l.consultar) continue;
    grupos.set(l.tresPorDos, [...(grupos.get(l.tresPorDos) ?? []), l.precio]);
  }
  const resultado = new Map<string, number>();
  for (const [grupo, precios] of grupos) {
    const gratis = Math.floor(precios.length / cadaCuantas(grupo));
    const ahorro = precios.sort((a, b) => a - b).slice(0, gratis).reduce((s, p) => s + p, 0);
    if (ahorro > 0) resultado.set(grupo, ahorro);
  }
  return resultado;
};

/** Lo que se ahorra en total con las ofertas. */
export const descuento = () => [...ahorros().values()].reduce((s, a) => s + a, 0);

/** La etiqueta de la fila del descuento: «Oferta 2x1», «Oferta 2x1 + 3x2»… */
export const etiquetaDescuento = () => {
  const nombres = [...new Set([...ahorros().keys()].map(nombreOferta))];
  return nombres.length ? `Oferta ${nombres.join(' + ')}` : 'Oferta';
};

/** ¿Algún precio del pedido es orientativo? Entonces el total también lo es. */
export const hayOrientativos = () => memoria.some((l) => l.orientativo);

/** ¿Solo hay preguntas? Entonces no hay ni total ni envío que enseñar todavía. */
export const soloConsultas = () => memoria.length > 0 && memoria.every((l) => l.consultar);

export function anadir(linea: Linea) {
  if (contiene(linea.id)) return false;
  memoria = [...memoria, linea];
  escribirAlmacen(memoria);
  avisar();
  return true;
}

export function quitar(id: string) {
  memoria = memoria.filter((l) => l.id !== id);
  escribirAlmacen(memoria);
  avisar();
}

export function vaciar() {
  memoria = [];
  escribirAlmacen(memoria);
  avisar();
}

export function suscribir(oyente: (lineas: Linea[]) => void) {
  oyentes.add(oyente);
  oyente(memoria);
  return () => oyentes.delete(oyente);
}

/** Otra pestaña ha tocado el carrito: mantenerlo en sincronía. */
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== CLAVE) return;
    memoria = leerAlmacen();
    avisar();
  });
}
