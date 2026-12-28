# Despensa familiar

Este repositorio corresponde únicamente a CarlaU13/Despensa. Trabajá en el checkout de Despensa; nunca escribas en otros proyectos ni uses repositorios ajenos.

La aplicación tiene dos cuentas familiares independientes, cada una compartible dentro de su familia. DB conserva el inventario original y las sesiones; DB_SECOND contiene exclusivamente el inventario de la segunda cuenta. La base se elige en el servidor desde la sesión autenticada, nunca desde parámetros del cliente. Ambas contraseñas son aleatorias de alta entropía: no hay cambio por contraseña elegida.

No confirmes despliegues sin evidencia. La cuenta de alojamiento debe pertenecer a la persona usuaria. No subas secretos, credenciales, bases locales ni copias de datos familiares a Git.

Validación: Node.js 24 o posterior, `npm run check` y `npm test`. Las reglas puras en src/domain.mjs y public/domain.mjs deben ser idénticas.

La interfaz no depende de frameworks. El lector ZXing se empaqueta con npm run build:scanner y se sirve desde public/vendor; no cargar código desde CDN. La consulta externa de códigos usa solo los dominios Open Facts permitidos, después de autenticar la sesión, sin enviar imágenes ni datos familiares. Mantené consultas SQL parametrizadas, autorización en cada endpoint, protección de origen y transacciones para cambios de varias entidades.
