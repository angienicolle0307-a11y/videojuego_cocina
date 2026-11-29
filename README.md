# Sazón Callejero — Cocina Colombiana 3D

Videojuego 3D cooperativo y contrarreloj ambientado en un puesto callejero de comida típica colombiana.

## 1. Jugar Solo (sin servidor)
- Haz doble clic directamente sobre `index.html`.
- Presiona **«Jugar Solo (Nivel 1)»**.

## 2. Probar Multijugador en Línea (Local)
Requiere tener instalado **Node.js 18+** (`https://nodejs.org`).

1. Abre una terminal en la carpeta del proyecto.
2. Instala las dependencias:
   ```bash
   npm install
   ```
3. Inicia el servidor:
   ```bash
   npm start
   ```
4. Abre `http://localhost:3000` en tu navegador.
5. Para probar con varios jugadores en tu misma PC o red Wi-Fi:
   - Abre otra pestaña (o ventana incógnito) en `http://localhost:3000`, o desde otro dispositivo en la misma red abre `http://TU_IP_LOCAL:3000`.
   - En una ventana pulsa **Crear Sala**, copia el código de 5 letras o el enlace de invitación, y únete desde la otra ventana.

## 3. Publicar en Internet (Gratis, ej. Render)
1. Sube esta carpeta a un repositorio en **GitHub**.
2. Crea una cuenta en [Render](https://render.com) → **New +** → **Web Service**.
3. Conecta tu repositorio de GitHub y configura:
   - **Runtime:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
4. Haz clic en **Create Web Service**. Render te dará una URL pública `https://tu-app.onrender.com` que podrás compartir con tus amigos para jugar desde computador o celular.
