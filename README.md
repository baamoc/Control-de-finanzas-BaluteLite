# baluteLite

baluteLite es una aplicación web académica para el control de finanzas personales. Su objetivo es permitir que cada usuario registre ingresos y gastos, consulte un balance general y organice sus movimientos por categoría.

## Estructura del proyecto

- `index.html`: punto de entrada del proyecto.
- `login.html`: pantalla de acceso y registro.
- `dashboard.html`: resumen financiero principal.
- `movimientos.html`: registro, edición, eliminación y consulta de movimientos.
- `css/`: estilos base y estilos por contexto.
- `js/`: módulos JavaScript organizados por responsabilidad.
- `docs/`: documentación del proyecto.

## Estado actual

El proyecto se encuentra funcional y desplegado en producción. La aplicación incluye:

- autenticación con Firebase Authentication
- persistencia de movimientos con Cloud Firestore por usuario autenticado
- dashboard con resumen de ingresos, gastos y balance
- CRUD completo de movimientos
- filtros y validaciones en cliente
- diseño responsivo para escritorio y móvil
- despliegue en Firebase Hosting

## Fase 7B completada

La fase de despliegue en Firebase Hosting fue completada correctamente.

- URL pública del sistema: `https://balutelite.web.app`
- Entorno de despliegue: Firebase Hosting
- Estado del despliegue: exitoso

## Pruebas realizadas en producción

Se realizaron pruebas funcionales sobre la URL pública del sistema:

- acceso desde navegador de escritorio
- acceso desde teléfono móvil
- inicio de sesión y cierre de sesión
- protección de rutas privadas
- creación, edición y eliminación de movimientos
- lectura de movimientos desde Cloud Firestore
- actualización correcta del dashboard por usuario autenticado

## Aclaración técnica

El proyecto utiliza Firebase como **Backend as a Service (BaaS)**. Esto significa que la autenticación, la base de datos y el hosting son proporcionados por servicios de Firebase.

No se implementó un backend propio con Node.js, Express, Java, .NET o Python.

## Estado final del proyecto

baluteLite queda como una aplicación web académica completa, defendible y publicada en línea. Cumple con los objetivos principales de la materia:

1. estructura semántica con HTML
2. diseño visual y responsivo con CSS
3. lógica de interacción con JavaScript
4. autenticación y persistencia de datos con Firebase
5. despliegue web con URL pública

## Observación final

El proyecto está listo para demostración, defensa académica y futuras mejoras incrementales.
