# Molinex — Landing de Aplicaciones Web

Página pública de Molinex, una plataforma de inteligencia operativa para plantas de pilado de arroz. Presenta el producto, el equipo, los planes y el contacto comercial; dirige a la aplicación web para contratar planes, iniciar sesión y utilizar el sistema.

Proyecto académico del equipo [Vanguard-app-web](https://github.com/Vanguard-app-web) para el curso **1ASI0730 — Aplicaciones Web (UPC)**.

## Tecnologías

- HTML5 y CSS3.
- JavaScript con módulos ES.
- Node.js 22+ y Playwright para desarrollo y verificación.

## Desarrollo local

```bash
npm ci
npm run dev
```

El servidor imprime la dirección local seleccionada. Si la variable `PORT` existe, utiliza ese puerto; en caso contrario usa `5500`.

## Verificación

```bash
npm run check
npm test
```

Con el servidor local activo, `npm run verify:public` ejecuta únicamente diagnósticos `GET`, `HEAD` y `OPTIONS`. No envía formularios ni crea información comercial.

## Productos desplegados

- [Frontend — Aplicación web](https://red-sand-0da76971e.1.azurestaticapps.net/plans).
- [Backend — Documentación de la API](https://molinex-backend-appweb-vanguard-bkeyccezegcbc4ga.canadacentral-01.azurewebsites.net/scalar/v1).
- [Landing — GitHub Pages](https://vanguard-app-web.github.io/molinex-website/).

## Documentación

- [Hallazgos de integración local](docs/local-integration.md).
- [Informe académico](https://github.com/Vanguard-app-web/molinex-report-apweb).
