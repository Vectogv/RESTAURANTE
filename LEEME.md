# Mi Finquita: sistema del restaurante

El cliente escanea el QR de su mesa, elige platos y envía el pedido. La cocina lo recibe con el número de la mesa y el cajero cobra. Los platos que tienen existencias anotadas se descuentan solos; los insumos no.

## Quién entra y cómo

| Persona | Entra con | Qué hace |
|---|---|---|
| Dueño | correo y contraseña | Carta, usuarios, inventario, gastos, reportes y configuración |
| Cajero | correo y contraseña | Mesas, cobros y su propia caja |
| Mesero | PIN | Toma pedidos y marca los entregados |
| Cocina | PIN | Ve y prepara los pedidos |
| Cliente | el QR de la mesa | Pide y mira su cuenta |

Los aseadores se anotan en **Usuarios** para registrar sus pagos, pero no entran al sistema. Solo los cajeros abren caja y cobran.

## Usarlo en este computador

1. Haz doble clic en `iniciar.bat`. La primera vez necesita internet, y también tener instalados Python y Node.js.
2. Si Windows pregunta por el firewall, permite el acceso en redes **privadas**.
3. En el primer inicio, la ventana muestra el acceso del dueño y el PIN de cocina. Anótalos.
4. Abre http://localhost:8080 y entra como dueño.
5. En **Configuración** cambia el correo y la contraseña. En **Usuarios** cambia el PIN de cocina. Hazlo antes de atender clientes.
6. No cierres la ventana negra mientras el restaurante trabaja.

Los celulares y la tablet deben estar en el mismo WiFi. Después de la primera vez funciona sin internet, con el router encendido.

## Empezar con datos reales

El programa `empezar.py` hace una **copia limpia** de la información. El archivo original no se toca.

- **Borra:** pedidos, cuentas, pagos, cajas, entradas y salidas de dinero, gastos con sus fotos y movimientos de inventario.
- **Conserva:** mesas y sus QR, carta, fotos, cantidades actuales, insumos, configuración y usuarios.
- Todos tendrán que volver a entrar.

Si ya anotaste gastos reales, como el arriendo, también se borran: tendrás que escribirlos de nuevo.

1. Cobra o cancela lo pendiente y cierra la ventana del sistema. Lo que se registre después no quedará en la copia.
2. Abre la carpeta `backend`, escribe `cmd` en la barra de la dirección y oprime Enter.
3. Escribe:

   ```
   venv\Scripts\python empezar.py restaurante.db restaurante-real.db
   ```

   Para quitar también los cajeros, meseros y aseadores de prueba, agrega `--sin-usuarios` al final.
4. Lee el resultado. Debe decir **Copia lista y revisada**. Si aparece **ATENCIÓN**, sigue lo que indica.

Según dónde lo vayas a usar:

- **En este computador:** con el sistema cerrado, cambia el nombre de `restaurante.db` a `restaurante-prueba.db`. Luego cambia `restaurante-real.db` a `restaurante.db` y abre `iniciar.bat`. Si ves archivos terminados en `-wal` o `-shm`, no los borres ni sigas: pide ayuda.
- **En internet:** guarda `restaurante-real.db` para el paso siguiente.

Antes de abrir al público revisa precios, platos agotados, cantidades del inventario, usuarios y PIN. Cada cajero abre su caja contando el dinero de base.

## Publicarlo en internet

Se usan dos servicios: **Railway** guarda la información y **Vercel** muestra las pantallas. Pide ayuda a alguien que los conozca. Revisa antes el costo de cada plan.

### 1. Railway

1. Crea un servicio desde el repositorio y pon `backend` como carpeta raíz.
2. Agrega un volumen (el disco donde queda la información) en `/data`. **Sin él, los datos se borran con cada actualización.**
3. Deja una sola réplica.
4. Agrega estas variables **antes del primer arranque**:

   | Variable | Valor |
   |---|---|
   | `RESTAURANTE_DB` | `/data/restaurante.db` |
   | `TZ` | `COT5` (hora de Colombia) |
   | `COOKIE_SEGURA` | `1` |
   | `DUENO_CORREO` | el correo del dueño |
   | `DUENO_CLAVE` | una contraseña larga que no uses en otro lugar |

5. Para conservar tu carta y tus QR, sube la copia limpia al volumen **antes del primer arranque**. Con el programa de Railway, desde `backend`:

   ```
   railway volume files upload restaurante-real.db /restaurante.db
   ```

   Comprueba que quedó como `/data/restaurante.db`. Si el sistema ya arrancó allí, no reemplaces ese archivo: sube la copia con otro nombre y cambia `RESTAURANTE_DB` para que apunte a ella.

   Si no subes nada, el sistema empieza con una carta de ejemplo y **otros QR**. El PIN de cocina sale en los registros de Railway: cámbialo al entrar.
6. Crea la dirección pública del servicio. Al abrirla con `/api/sesion` al final debe aparecer el nombre del restaurante.

`DUENO_CORREO` y `DUENO_CLAVE` solo sirven para crear el acceso del dueño cuando todavía no existe. Después se cambia en **Configuración**; cambiar las variables no tiene efecto.

### 2. Vercel

1. En `web/vercel.json` reemplaza `CAMBIAR-POR-TU-BACKEND.up.railway.app` por la dirección de Railway. Deja el `https://` y el `/api/:ruta*`.
2. Crea un proyecto desde el mismo repositorio, con `web` como carpeta raíz, y publícalo.
3. Abre la dirección de Vercel. Esa es la que usarán el personal y los clientes.

### 3. Comprobar antes de atender

1. Entra como dueño y **cambia la contraseña en Configuración**.
2. Haz un pedido desde un celular con datos móviles, sin WiFi, y mira que llegue a la cocina.
3. Confirma que la hora del pedido sea la de Colombia.
4. Cancela ese pedido.
5. Vuelve a desplegar en Railway y confirma que la información sigue ahí.

Desde ese momento usa **solo** la dirección de internet. El computador y Railway no comparten información.

Publicado así, el restaurante necesita internet para trabajar.

## Códigos QR

Cada QR une dos cosas: la dirección del sistema y el código secreto de la mesa. El código no cambia al limpiar los datos ni al cambiar el nombre del restaurante.

1. Decide primero la dirección definitiva. Si vas a comprar un dominio propio, hazlo antes de imprimir.
2. En **Códigos QR** escribe esa dirección y oprime **Fijar dirección**.
3. Prueba un código con un celular y después imprime todos.

Los QR impresos con la dirección del computador no sirven en internet: al publicar hay que imprimirlos una vez más. Si quitas una mesa, su QR deja de funcionar.

## Copias de seguridad

- **En el computador:** cierra el sistema y copia `backend/restaurante.db` a una memoria USB o a un disco externo.
- **En internet:** activa las copias del volumen en Railway y revisa cada cuánto se hacen.

Ese archivo tiene las ventas y los datos de acceso. No lo envíes por chat ni lo subas al repositorio, que es público. Tampoco escribas allí contraseñas o PIN.

## Si algo falla

- **El celular no abre el menú:** en el computador, revisa que esté en el mismo WiFi. En internet, revisa la dirección de `vercel.json`.
- **"Demasiados intentos":** espera un minuto.
- **No deja cobrar:** el cajero debe abrir su caja primero.
- **Se borró la información al actualizar:** falta el volumen en `/data`, o `RESTAURANTE_DB` está mal escrita.

## Para quien da soporte

- `backend/`: Flask y SQLite. `web/`: React con Vite.
- Pruebas, con una base temporal: en `backend`, `venv\Scripts\python pruebas.py`.
- El diseño está en los archivos `.css` de `web/src`.
