# Bitácora y Contexto del Proyecto — Liquidación Diaria (PWA Offline/Online + VPS)

Este documento resume todas las decisiones funcionales, arquitectura, reglas de negocio, flujos de seguridad y estado actual del despliegue del proyecto **Liquidación Diaria**, basado en el análisis del archivo `Ventas.xlsx` (pestañas de Noviembre y Diciembre).

---

## 1. Objetivo del Proyecto
Crear una aplicación **Web + Android (PWA instalable)** con soporte **Offline / Online** desplegada en **VPS propio con Docker Compose y Dokploy**, para gestionar la liquidación diaria de productos entregados/vendidos, comisiones (ganancias), conteo de dinero por denominación (cuadre de caja) y metas mensuales.

---

## 2. Arquitectura y Stack Tecnológico
- **Repositorio GitHub:** `https://github.com/DF-VeraP/Proyect_Liquidacion.git` (rama `main`)
- **Dominio de producción:** `https://liquidacion.verapd.xyz` (Nginx en Ubuntu + Certbot HTTPS → proxy a contenedor `frontend` en puerto `8080`, desplegado con Dokploy)
- **Frontend (PWA):** React 18 + TypeScript + Vite + Tailwind CSS + `vite-plugin-pwa` + IndexedDB (`Dexie.js`) para guardado offline y sincronización automática al recuperar conexión.
- **Backend:** Node.js 20 + Express + TypeScript + Prisma ORM + Zod + JWT + Nodemailer (SMTP).
- **Base de Datos:** PostgreSQL 16 (Docker Compose).

---

## 3. Reglas de Negocio y Seguridad Acordadas

### Roles y Permisos
- **`ADMIN`:**
  - Resumen consolidado de liquidaciones con filtros por mes y por vendedor.
  - Crea vendedores, los activa o inactiva, y controla el permiso de **Conteo de dinero por denominación (`canCountCash`)** por vendedor.
  - Reenvía códigos temporales de bienvenida (24h).
  - Gestiona el catálogo de productos: edita **Precio Empresa**, **Comisión**, estado activo/inactivo y agrega nuevos productos (los cambios de precio **no alteran** liquidaciones históricas porque se guarda snapshot en `LiquidationItem`).
  - Visualiza y **desbloquea IPs** bloqueadas.
  - Puede alternar a **Modo Vendedor** y editar **Mi Perfil (Datos Personales)**.
- **`VENDOR` (Vendedor):**
  - **Pestaña Liquidar Día:**
    - Selector de fecha + botón rápido **"Hoy"** (útil cuando se cuadran cuentas de un día anterior, ej. sábado trabajado liquidado el domingo).
    - **4 productos visibles por defecto:** `Yogurt`, `Jugo`, `Tajadox250`, `Enterox250`, en un contenedor de **alto fijo con scroll interno** (`max-h-[340px]`).
    - Botón **`+ Agregar otro producto`** que abre un modal con **buscador en tiempo real** para sumar otros productos del catálogo.
    - Cálculo en vivo de subtotal por producto, comisión por producto, **Total a liquidar a la empresa** y **Ganancia del día**.
    - **Conteo de dinero por denominación** (solo visible si el Admin activó `canCountCash`): ingreso por **valor total** (ej. `450000` en billetes de `$50.000`).
      - Monedas: `$1.000`, `$500`, `$200`, `$100`, `$50`.
      - Billetes: `$100.000`, `$50.000`, `$20.000`, `$10.000`, `$5.000`, `$2.000`.
      - Subtotales, Total Dinero y **Cuadre / Diferencia** (`TotalDinero - TotalLiquidar`).
    - Guardado **Offline-First** (IndexedDB + sincronización automática al volver internet) y botón **Copiar para WhatsApp**.
  - **Pestaña Productos:**
    - Tabla de consulta rápida con **buscador en tiempo real** y columnas: `#` (consecutivo), `Producto / Descripción`, `Precio`, `Comisión` y `Valor de Tienda` (`Precio + Comisión`).
  - **Pestaña Meta e Historial:**
    - El **propio vendedor** gestiona y edita su **Meta del mes ($)** (con formato automático de separador de miles `.`) y sus **Días hábiles a trabajar** (para adaptarse a paros, festivos o imprevistos).
    - Filtro de historial: **Últimos 5 días** (por defecto), **Este mes**, **Este año** y **Fecha específica** (búsqueda reactiva inmediata; si no hay registros muestra *"Sin datos en esta fecha"*).
    - Tarjetas dinámicas según el filtro activo: **Sumatoria de Ventas** y **Sumatoria de Ganancia**.
    - Al hacer clic en un día se abre un **modal con el detalle completo** de productos vendidos, totales, cuadre y opción **Editar este día**.
  - **Mi Perfil (Datos Personales):** compartido para Admin y Vendedor (editar nombre, correo y cambiar contraseña con ícono de ojo).

### Autenticación, SMTP y Bloqueo de IP
- **Entrada progresiva Web → Login:** pantalla de bienvenida animada con barra de progreso (`0% → 100%`) que transiciona al Login en pantalla dividida (Web) / centrado (móvil), con **ícono de ojo** para ver/ocultar contraseña.
- **Alta de vendedor por Admin:** envía por SMTP un código temporal de **4 dígitos** válido por **24 horas**. Al entrar por primera vez exige cambio obligatorio de contraseña.
- **Olvidé mi contraseña:** modal donde digita su correo; si existe, envía un código temporal de **4 dígitos** válido por **55 segundos** y al ingresar exige cambio obligatorio de contraseña.
- **Protección contra fuerza bruta:** máximo **5 intentos fallidos** → bloqueo de **IP por 10 minutos** (soporte `trust proxy` para leer IP real detrás de Nginx). Solo el Admin puede desbloquear antes.

---

## 4. Catálogo Inicial Precargado (Diciembre — `Ventas.xlsx`)
| # | Producto | Precio Empresa | Comisión | Valor de Tienda |
|---:|---|---:|---:|---:|
| 1 | Yogurt | $12.550 | $1.950 | $14.500 |
| 2 | Jugo | $6.520 | $1.480 | $8.000 |
| 3 | Tajadox250 | $6.950 | $550 | $7.500 |
| 4 | Enterox250 | $6.800 | $600 | $7.400 |
| 5 | Q_Campesino | $11.350 | $1.150 | $12.500 |
| 6 | Q_Tajadox500 | $13.100 | $850 | $13.950 |
| 7 | Q_Enterox500 | $12.150 | $950 | $13.100 |
| 8 | Q_Bufala | $16.950 | $1.550 | $18.500 |
| 9 | GarrafaX1000 | $8.450 | $2.050 | $10.500 |
| 10 | M_Bandeja | $13.200 | $1.800 | $15.000 |
| 11 | Q_YapVaca | $16.450 | $1.050 | $17.500 |
| 12 | Kumis_3L | $18.700 | $3.300 | $22.000 |

---

## 5. Historial de Hitos Realizados
1. Análisis de `Ventas.xlsx` (Noviembre/Diciembre) y definición de requerimientos.
2. Creación completa del monorepo (`backend/`, `frontend/`, `docker-compose.yml`, `.env.example`, `README.md`).
3. Diseño e iteración de mockups interactivos (Login, Admin y Vendedor) aplicando cada ajuste al código real.
4. Configuración de Git y Node.js en disco `I:\tools` (con caché de npm en `I:`), verificación de builds (`tsc` + `vite build` + PWA) y push inicial (`cc40789`).
5. Despliegue en VPS con Dokploy + Nginx Ubuntu + Certbot HTTPS (`https://liquidacion.verapd.xyz`).
6. Fix en `backend/Dockerfile` (`openssl` + `node_modules` completos para `prisma db push` y `tsx prisma/seed.ts`) y animación de la barra de progreso de entrada (`14c26ff`).
