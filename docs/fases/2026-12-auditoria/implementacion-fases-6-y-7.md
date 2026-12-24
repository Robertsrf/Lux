# Lux by Emory · Fases 6 y 7

Fecha de verificación 24/12/2026. Rama `lux/implementacion-fases`.

## Base comprobada

GitHub y el último despliegue exitoso de Cloudflare coinciden en `f3524c0` (ejecución `51221417791`). Se cotejaron en solo lectura seis definiciones en Supabase con la instalación hasta #84 y las seis coincidieron. El trabajo continúa sobre las fases 1 a 5 de la rama, hasta #90.

Supabase devuelve 60 minutos de reserva, 40 % de inicial y 15 días para Lux. Los seis catálogos activos de revendedores tienen dos horas para reportar el pago. Uno permite abonos y da cinco días de plazo. Roberts confirmó que, si vence con dinero abonado, la clienta contacta a su revendedor para que este decida qué hacer con el abono.

## Cambios

- **Fase 6.** #91 usa la misma condición de elegibilidad de bases en SQL y navegador. Los catálogos enseñan la cotización del servidor, distinguen error y espera, y comprueban precio, tasa, variante, reglas y stock al confirmar. Se coteja también el importe que el mostrador presenta al cobrar. Los reintentos de la misma solicitud devuelven la operación previa.
- **Fase 7.** Inicio recibe los totales registrados y enlaza a las tareas. Dinero agrupa Caja y movimientos, Resultados y Capital. Guarda período y moneda para volver al panel y genera el Excel en una lectura de la base por ese período. Hay filtros de prioridad en Crédito, buscador en Inventario y Configuración, acciones de lotes a la vista y previsualización del plan y la reasignación de grupos. Se conservaron los enlaces de los módulos, incluidos los anteriores de Caja y Flujo.

## Evidencia de ensayo

- PostgreSQL 17 aislado. Lux y el catálogo de un revendedor compitieron por la última unidad. La segunda conexión esperó el bloqueo y la reserva se rechazó. Dos confirmaciones con la misma solicitud devolvieron un único token.
- La suite verifica tramos y códigos sobre el mismo carrito, cambios de tasa, precio y variante, código vencido, liberación de stock, precio del revendedor, idempotencia y rechazo de un total distinto en el mostrador. La exportación incluyó 1.001 movimientos sintéticos en el período. Las vistas previas de plan y grupos se probaron con reversión, aplicación y un cambio ajeno posterior. Dinero denegó la lectura a una vendedora.
- Edge con datos sintéticos comprobó Inicio, Dinero, Inventario, Lotes, Crédito y Configuración a 320, 390 y 1440 px. Se probó el cambio de período y moneda, navegación de vuelta, reintento de red y descarga de Excel. El acceso de navegador simuló la sesión y las llamadas apuntaron al PostgreSQL aislado. Se confirmaron pedidos desde ambos catálogos y se cotejó su precio con la base. Lux pidió revisar la cotización de nuevo al cambiar la etiqueta antes de apartar.
- Se aprobaron 192 pruebas del repositorio. La compilación pasó y la auditoría registró cero vulnerabilidades en dependencias de producción.

## Pendientes

Aplicar #91 y #92 después de las migraciones anteriores y antes de publicar el navegador. La validación integral de la fase 12 y la publicación en producción siguen el plan. `npm run verificar` requiere sesiones de un Supabase de ensayo con las migraciones aplicadas.
