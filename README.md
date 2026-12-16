# Liquidación Diaria (PWA Offline/Online + VPS)

Sistema web progresivo (PWA instalable en Android y escritorio) para gestionar liquidaciones diarias de productos, comisiones, conteo de dinero por denominación (cuadre de caja) y metas mensuales por vendedor.

## Características principales
- **PWA Offline-First:** Los vendedores pueden registrar liquidaciones sin internet (guardado en IndexedDB con Dexie.js) y se sincronizan automáticamente al recuperar conexión.
- **Catálogo precargado:** Incluye los 12 productos y precios de la pestaña de Diciembre de `Ventas.xlsx`.
- **Roles y permisos (`ADMIN` / `VENDOR`):**
  - El Admin crea vendedores, gestiona productos/precios/comisiones, configura metas mensuales, desbloquea IPs y activa/desactiva el permiso de **Conteo por denominación** por vendedor.
- **Seguridad y SMTP:**
  - Al crear un vendedor, se envía un código temporal de 4 dígitos (válido **24 horas**) y al ingresar exige cambiar contraseña de inmediato.
  - *"Olvidé mi contraseña"* envía un código de 4 dígitos por SMTP con expiración de **55 segundos** y exige cambio inmediato de contraseña.
  - Máximo **5 intentos fallidos** → bloqueo de IP por **10 minutos**, desbloqueable desde el panel Admin.

## Despliegue rápido en VPS (Docker Compose)

1. Copia `.env.example` a `.env` y configura tus credenciales de base de datos, Admin inicial y SMTP:
   ```bash
   cp .env.example .env
   ```
2. Levanta todos los servicios (PostgreSQL + Backend + Frontend PWA):
   ```bash
   docker compose up -d --build
   ```
3. La aplicación quedará disponible en `http://TU_IP:8080`.
   > **Nota para instalar como PWA en Android:** Chrome requiere **HTTPS** (por ejemplo, usando Nginx + Certbot o Caddy delante del puerto `8080`).

## Desarrollo local (con Node.js 20+)

1. **Backend:**
   ```bash
   cd backend
   cp .env.example .env
   npm install
   npx prisma db push
   npm run prisma:seed
   npm run dev
   ```
2. **Frontend:**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
