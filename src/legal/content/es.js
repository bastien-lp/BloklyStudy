/** Legal pages, Spanish. See fr.js, the reference text, for the markup. */
export default {
  ui: {
    home: 'Volver a Blokly Study',
    contents: 'Índice',
    updated: 'Versión del {date}',
    otherLanguages: 'Otros idiomas',
    privacy: 'Privacidad',
    notice: 'Aviso legal',
    skip: 'Ir al contenido',
  },
  privacy: {
    title: 'Política de privacidad',
    description: 'Qué datos usa Blokly Study, para qué, quién los ve, cuánto tiempo se guardan y cómo descargarlos o borrarlos.',
    lead: 'Blokly Study es una app para organizar tus repasos. Esta página explica qué datos usa, para qué, quién los ve y cómo recuperarlos o borrarlos.',
    brief: [
      'Sin publicidad, sin medición de audiencia, sin venta de datos.',
      'Puedes descargar o borrar todos tus datos directamente desde tu perfil.',
      'Blokly es para personas de {minAge} años o más.',
    ],
    sections: [
      {
        id: 'responsable', title: 'Quién es responsable de tus datos',
        blocks: [
          'El responsable del tratamiento es **{name}**, en Bélgica, que edita Blokly Study.',
          'Para cualquier pregunta sobre tus datos o para ejercer un derecho: {email}.',
        ],
      },
      {
        id: 'datos', title: 'Qué datos, y para qué',
        blocks: [
          'Solo tu correo electrónico, un apodo y la confirmación de tu edad son necesarios para abrir una cuenta. Todo lo demás es opcional: lo introduces tú al usar la app.',
          {
            table: {
              head: ['Datos', 'Para qué', 'Base legal'],
              rows: [
                ['**Tu cuenta**: correo, nombre mostrado, contraseña (cifrada con hash, no podemos leerla), fechas de creación y de conexión. Con Google: el nombre y la foto de tu cuenta de Google.', 'Conectarte y proteger tu cuenta', 'Prestación del servicio'],
                ['**Tu perfil**: apodo, foto, escuela, estudios, curso, presentación', 'Reconocerte y presentarte a los demás', 'Prestación del servicio'],
                ['**Tus repasos**: asignaturas, resúmenes, planificación, tareas, tarjetas, tests, exámenes y notas, diario, sesiones de concentración', 'Hacer funcionar tus herramientas en todos tus dispositivos', 'Prestación del servicio'],
                ['**Tu progreso**: XP, insignias, misiones, Reserva, invitaciones', 'Seguir tu progreso y dar las recompensas', 'Prestación del servicio'],
                ['**La clasificación**: apodo, XP, racha, foto de Google', 'Motivar con el juego. Puedes salir de ella en tu perfil.', 'Interés legítimo'],
                ['**Tus intercambios**: amigos, solicitudes, mensajes privados y de grupo, reacciones, sesiones y quiz en directo, estado «en línea»', 'Estudiar en grupo', 'Prestación del servicio'],
                ['**Lo que publicas**: mazos públicos, resúmenes de la biblioteca, comentarios, valoraciones', 'Compartir con otros estudiantes', 'Prestación del servicio'],
                ['**Tus documentos**: archivos enviados, subrayados, anotaciones', 'Guardarlos y mostrarlos', 'Prestación del servicio'],
                ['**Tus calendarios importados**: su dirección (enlace .ics)', 'Mostrar tus clases en la planificación', 'Prestación del servicio'],
                ['**Los textos enviados a la IA**', 'Crear tarjetas o un test, cuando lo pides', 'Prestación del servicio'],
                ['**Las notificaciones**: dirección técnica de tu dispositivo, ajustes, recordatorios programados', 'Enviarte los recordatorios elegidos', 'Consentimiento (tú las activas y puedes desactivarlas)'],
                ['**Tu opinión sobre Blokly**: nombre, escuela, nota, comentario', 'Mostrarla en la página de inicio si lo aceptas', 'Consentimiento'],
                ['**Tus mensajes de contacto**: nombre, correo, mensaje', 'Responderte', 'Interés legítimo'],
                ['**Bloqueos y denuncias**', 'Proteger a los usuarios y moderar', 'Interés legítimo'],
                ['**Datos técnicos**: dirección IP y tipo de dispositivo, en los registros de los proveedores de alojamiento', 'Hacer funcionar y proteger el sitio', 'Interés legítimo'],
                ['**Tu acuerdo**: versión aceptada de esta política, fecha', 'Demostrar que te lo hemos pedido', 'Obligación legal'],
              ],
            },
          },
          'Si pruebas la app sin cuenta, lo que escribes se queda en tu navegador y desaparece al cerrar la página.',
          'Ninguna decisión con un efecto importante sobre ti se toma de forma automática.',
        ],
      },
      {
        id: 'quien-ve', title: 'Quién ve tus datos',
        blocks: [
          {
            list: [
              '**Solo tú**: tus documentos no compartidos, tus anotaciones, tus calendarios importados, tus semanas tipo, tus ajustes de notificaciones y tu lista de personas bloqueadas.',
              '**Las personas implicadas**: tus mensajes privados y los de tus grupos, los documentos que compartes en ellos, tu casa según tu ajuste.',
              '**Las demás cuentas de Blokly**: tu ficha de perfil, tus grupos, tus mazos públicos y lo que publicas en la biblioteca.',
              '**Todo el mundo, incluso sin cuenta**: la clasificación, tu estado «en línea» y tu opinión si está publicada. La clasificación y el estado se desactivan en tu perfil.',
              '**El administrador de Blokly**: las denuncias y los mensajes de contacto. Los mensajes no están cifrados de extremo a extremo: el administrador puede acceder a ellos técnicamente, y solo lo hace para tratar una denuncia, resolver un problema de seguridad o cumplir la ley.',
            ],
          },
          {
            note: '**A tener en cuenta.** La app no muestra a nadie tus tareas, tu planificación, tus notas ni tu diario. Pero hoy se guardan en el mismo lugar que tu ficha de perfil, que una persona conectada podría leer con herramientas técnicas. No escribas ahí nada delicado, como información sobre tu salud.',
          },
        ],
      },
      {
        id: 'proveedores', title: 'Nuestros proveedores, y adónde van los datos',
        blocks: [
          'No vendemos ni alquilamos tus datos. Pasan por estos proveedores, que hacen funcionar la app para nosotros:',
          {
            table: {
              head: ['Proveedor', 'Función', 'Dónde'],
              rows: [
                ['**Google Firebase**', 'Conexión, base de datos, funciones en directo', 'Base principal: {firestoreRegion}. Funciones en directo: Bélgica. Conexión: Estados Unidos.'],
                ['**Cloudflare**', 'Documentos, biblioteca, notificaciones, calendarios importados, IA', 'Red mundial, incluidos los Estados Unidos'],
                ['**GitHub Pages**', 'Aloja el sitio, y por tanto ve tu dirección IP', 'Estados Unidos'],
                ['**El servicio de notificaciones de tu navegador** (Google, Apple, Mozilla o Microsoft)', 'Entrega las notificaciones, cifradas', 'Según tu navegador'],
              ],
            },
          },
          'Si te conectas con Google, Google también trata esa conexión por su cuenta, según [sus reglas](https://policies.google.com/privacy).',
          'Para los datos que salen de la Unión Europea, estos proveedores se apoyan en el Marco de Privacidad de Datos UE-EE. UU. o en las cláusulas contractuales tipo de la Comisión Europea.',
          'Los enlaces a Ko-fi, Instagram y TikTok no transmiten nada hasta que haces clic en ellos.',
        ],
      },
      {
        id: 'ia', title: 'La inteligencia artificial',
        blocks: [
          'Cuando pides a la IA que cree tarjetas o un test, el texto que has elegido se envía a un modelo (Llama, de Meta) que funciona en Cloudflare. No lo acompañan ni tu nombre ni tu correo.',
          'No guardamos ni el texto ni la respuesta en bruto. Cloudflare se compromete a no usarlo para entrenar modelos.',
          'Evita pegar ahí información personal, tuya o de otras personas.',
        ],
      },
      {
        id: 'plazos', title: 'Cuánto tiempo los guardamos',
        blocks: [
          {
            table: {
              head: ['Datos', 'Plazo'],
              rows: [
                ['Cuenta, perfil, repasos, progreso, amigos, documentos, opiniones, mensajes de contacto', 'Mientras exista tu cuenta, salvo lo que borres antes'],
                ['Detalle de cada sesión de concentración', '35 días (los totales se mantienen)'],
                ['Mensajes', 'Hasta que los borres. Si eliminas tu cuenta, su texto se borra.'],
                ['Estado «en línea» y «escribiendo»', 'Retirados cuando sales de la app'],
                ['Recordatorios programados', '7 días como máximo'],
                ['Contadores de uso (IA, envío de archivos) y registro de envío de notificaciones', '2 días'],
                ['Copia de seguridad de un calendario importado', '30 días'],
                ['Registro de tu dispositivo para las notificaciones', 'Hasta que las desactives o caduque'],
                ['Personas bloqueadas', 'Hasta que las desbloquees'],
                ['Denuncias', '{reportMonths} meses después de tratarlas, aunque se elimine una de las cuentas'],
                ['Copias de seguridad de Google', 'Borradas como máximo 180 días después de la eliminación'],
              ],
            },
          },
        ],
      },
      {
        id: 'derechos', title: 'Tus derechos, y cómo ejercerlos',
        blocks: [
          'Abre tu perfil en la app y luego los ajustes.',
          {
            list: [
              '**Acceder a tus datos y llevártelos**: «Descargar mis datos» te da un archivo JSON completo.',
              '**Corregirlos**: modifícalos directamente en la app.',
              '**Borrarlos**: «Eliminar mi cuenta».',
              '**Oponerte o limitar**: sal de la clasificación, oculta tu estado «en línea» o tu ficha de perfil en los ajustes de privacidad.',
              '**Retirar tu consentimiento**: desactiva las notificaciones en la app. Para una opinión publicada, escríbenos.',
            ],
          },
          'También puedes escribirnos a {email}. Respondemos en el plazo de un mes.',
          'Si nuestra respuesta no te convence, puedes presentar una reclamación ante la **Autoridad de Protección de Datos** belga (APD/GBA), rue de la Presse 35, 1000 Bruselas, [autoriteprotectiondonnees.be](https://www.autoriteprotectiondonnees.be), o ante la autoridad del país donde vives.',
        ],
      },
      {
        id: 'eliminacion', title: 'Cuando eliminas tu cuenta',
        blocks: [
          {
            list: [
              'Tu perfil, tus repasos, tus documentos, tus mazos públicos, tus opiniones y tu puesto en la clasificación se borran.',
              'En las conversaciones, tu nombre pasa a ser «Cuenta eliminada» y el texto de tus mensajes se borra. Los mensajes de los demás se mantienen.',
              'Desapareces de las listas de amigos y de los grupos. Un grupo que creaste pasa al miembro más antiguo, o desaparece si está vacío.',
              'Las denuncias se mantienen hasta el final de su plazo, para proteger a los demás usuarios.',
            ],
          },
          'La eliminación es inmediata y definitiva. Acuérdate de descargar tus datos antes.',
        ],
      },
      {
        id: 'moderacion', title: 'Bloquear y denunciar',
        blocks: [
          'Una persona a la que bloqueas ya no puede enviarte mensajes privados ni solicitudes de amistad. No se le avisa.',
          'Cuando denuncias un perfil, un mensaje o un mazo, guardamos el motivo, tu comentario, una copia del contenido en el momento de la denuncia, tu identidad y la de la persona denunciada. Solo el administrador puede verlo. Esta información se borra {reportMonths} meses después de tratar la denuncia.',
        ],
      },
      {
        id: 'cookies', title: 'Cookies y almacenamiento del navegador',
        blocks: [
          'Blokly no instala ninguna cookie publicitaria ni rastreador. La app guarda en tu navegador lo que necesita para funcionar: tu conexión, tus preferencias, el temporizador en curso y una copia de tus datos para usarla sin conexión.',
          'Este almacenamiento es indispensable para el servicio que pides, así que no requiere un aviso de consentimiento. Puedes borrarlo en los ajustes de tu navegador, y entonces se cerrará tu sesión.',
          'Las fuentes están alojadas en nuestro sitio: tu dirección IP no se transmite a Google Fonts. La ventana de conexión de Google pertenece a Google y usa sus propias cookies.',
        ],
      },
      {
        id: 'edad', title: 'Edad mínima',
        blocks: [
          'Hay que tener al menos {minAge} años para crear una cuenta, la edad fijada en Bélgica para consentir por uno mismo el tratamiento de sus datos en línea. Si la ley de tu país fija una edad mayor, pide permiso a tu madre, padre o tutor.',
          'Si crees que un menor de {minAge} años tiene una cuenta, escríbenos a {email}: la eliminaremos.',
        ],
      },
      {
        id: 'seguridad', title: 'Seguridad',
        blocks: [
          'Los intercambios con la app están cifrados (HTTPS). Unas reglas verificadas por el servidor deciden quién puede leer o modificar cada dato. Si una filtración supusiera un riesgo para ti, avisaríamos a la autoridad, y también a ti si el riesgo es alto.',
        ],
      },
      {
        id: 'cambios', title: 'Si esta política cambia',
        blocks: [
          'La fecha de la versión figura al principio de la página. Si hay un cambio importante, la app te pide que la aceptes en tu siguiente conexión.',
        ],
      },
    ],
  },
  notice: {
    title: 'Aviso legal',
    description: 'Editor, proveedores de alojamiento y uso de los contenidos de Blokly Study.',
    lead: 'Quién publica Blokly Study, quién lo aloja y a quién pertenecen los contenidos.',
    sections: [
      {
        id: 'editor', title: 'Editor',
        blocks: [
          { facts: [['Nombre', '{name}'], ['Dirección', '{address}'], ['Correo', '{email}'], ['Número de empresa (Bélgica)', '{company}'], ['Sitio', 'https://bloklystudy.app/']] },
        ],
      },
      {
        id: 'alojamiento', title: 'Alojamiento',
        blocks: [
          {
            list: [
              '**El sitio**: GitHub Pages, GitHub, Inc., 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, Estados Unidos.',
              '**Las cuentas y los datos**: Firebase, Google Ireland Limited, Gordon House, Barrow Street, Dublín 4, Irlanda.',
              '**Los documentos y las notificaciones**: Cloudflare, Inc., 101 Townsend Street, San Francisco, CA 94107, Estados Unidos.',
            ],
          },
        ],
      },
      {
        id: 'contenidos', title: 'Contenidos',
        blocks: [
          'El nombre, el logo, los textos, las ilustraciones y el código de Blokly Study pertenecen a su editor o se usan bajo licencia. Las licencias de las fuentes [figuran aquí](/fonts/LICENSES.txt).',
          'Lo que escribes o publicas en la app sigue siendo tuyo. Publica solo contenidos de los que tengas los derechos.',
        ],
      },
      {
        id: 'denunciar', title: 'Denunciar un contenido',
        blocks: [
          'Hay un botón «Denunciar» en los perfiles, los mensajes y los mazos públicos. También puedes escribir a {email}, indicando dónde está el contenido y cuál es el problema.',
        ],
      },
      {
        id: 'datos', title: 'Datos personales',
        blocks: ['Todo está explicado en la [política de privacidad]({privacyUrl}).'],
      },
      {
        id: 'ley', title: 'Ley aplicable',
        blocks: ['Este aviso se rige por la ley belga. Si eres consumidor, conservas la protección de las leyes de tu país de residencia.'],
      },
    ],
  },
};
