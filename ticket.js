// 1. Configuración de Firebase y Servicios Institucionales Oficiales
const firebaseConfig = {
    apiKey: "AIzaSyDDcGT88IspX4-_TOKtQcdeo-93favOuoY",
    authDomain: "gestion-mantenimiento-ap-20f51.firebaseapp.com",
    projectId: "gestion-mantenimiento-ap-20f51",
    storageBucket: "gestion-mantenimiento-ap-20f51.firebasestorage.app",
    messagingSenderId: "792321276987",
    appId: "1:792321276987:web:3494cc6f399b0d83e5301e",
    measurementId: "G-XLE9Y7FPGM"
};

if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
}
const db = firebase.firestore();
const auth = firebase.auth();
let ticketsLocales = [];

const modal = document.getElementById('modalTicket');
const form = document.getElementById('formRegistroTicket');
const modalTitulo = document.getElementById('modalTitulo');
const editDocId = document.getElementById('editDocId');

// --- VARIABLES ADICIONALES DEL DOM PARA EL CHAT INTERACTIVO DEL USUARIO ---
const panelChatUser = document.getElementById('panelChatUsuario');
const contenedorMsgsUser = document.getElementById('chatUsuarioMensajes');
const formChatUser = document.getElementById('formResponderChatUsuario');
let desuscribirChatUser = null;

// Cierre manual de la sala del chat en espejo
if (document.getElementById('btnCerrarChatUsuario')) {
    document.getElementById('btnCerrarChatUsuario').addEventListener('click', () => {
        panelChatUser.style.display = 'none';
        if (desuscribirChatUser) { 
            desuscribirChatUser(); 
            desuscribirChatUser = null; 
        }
    });
}

// --- 2. GESTIÓN DEL PANEL MODAL FLOTANTE ---
document.getElementById('btnAbrirModal').addEventListener('click', () => {
    modalTitulo.innerText = "Levantar Nuevo Ticket";
    editDocId.value = ""; 
    const hoy = new Date().toISOString().split('T')[0];
    const inputFecha = document.getElementById('ticketFechaPeticion');
    if (inputFecha) inputFecha.value = hoy;
    modal.style.display = 'flex';
});

document.getElementById('btnCancelarModal').addEventListener('click', () => {
    modal.style.display = 'none';
    form.reset();
    editDocId.value = "";
});

window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.style.display === 'flex') {
        modal.style.display = 'none';
        form.reset();
        editDocId.value = "";
    }
});

// --- 3. ESCRITURA, ALMACENAMIENTO Y CONTROL DEL STATUS DEFAULT ---
form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const tipo = document.getElementById('ticketTipo').value;
    const marca = document.getElementById('ticketMarca').value;
    const modelo = document.getElementById('ticketModelo').value;
    const serie = document.getElementById('ticketSerie').value;
    const detalle = document.getElementById('ticketDetalle').value.trim();
    const condicion = document.getElementById('ticketCondicion').value;
    const fechaPeticion = document.getElementById('ticketFechaPeticion').value;
    const urgente = document.getElementById('ticketUrgente').value;
    const idParaEditar = editDocId.value;

    const emailUsuarioLogueado = localStorage.getItem("userEmail");

    if (!emailUsuarioLogueado) {
        alert("Error de sesión: Por favor vuelva a iniciar sesión.");
        window.location.href = "index.html";
        return;
    }

    try {
        const selectTipo = document.getElementById('ticketTipo');
        const opcionEquipo = selectTipo.options[selectTipo.selectedIndex];
        const area = opcionEquipo ? (opcionEquipo.getAttribute('data-area') || '') : '';
        const departamento = opcionEquipo ? (opcionEquipo.getAttribute('data-departamento') || '') : '';

        const datosTicket = {
            tipo, marca, modelo, serie, detalle, condicion, fechaPeticion, urgente,
            area, departamento,
            usuarioEmail: emailUsuarioLogueado
        };

        if (idParaEditar) {
            await db.collection("tickets").doc(idParaEditar).update(datosTicket);
            alert("¡Ticket modificado correctamente!");
        } else {
            datosTicket.status = "Abierto";
            datosTicket.fechaCreacion = firebase.firestore.FieldValue.serverTimestamp();
            await db.collection("tickets").add(datosTicket);
            alert("¡Ticket añadido correctamente!");
        }

        form.reset();
        editDocId.value = "";
        modal.style.display = 'none';

    } catch (error) {
        console.error("Error al procesar el ticket: ", error);
        alert("Error al procesar la operation: " + error.message);
    }
});

// --- 4. MOTOR INTELIGENTE: DETECTAR MENSAJES NUEVOS EN SEGUNDO PLANO ---

// --- 4. MOTOR INTELIGENTE: DETECTAR MENSAJES NUEVOS EN SEGUNDO PLANO (CORREGIDO) ---
function cargarTicketsDelUsuario(emailUsuario) {
    const tbody = document.getElementById("tablaTicketsCuerpo");
    if (!tbody) return;

    const correoLimpio = (emailUsuario || "").trim().toLowerCase();

    db.collection("tickets")
      .where("usuarioEmail", "==", correoLimpio)
      .onSnapshot(async (snapshot) => {
        
        if (snapshot.empty) {
            tbody.innerHTML = `<tr><td colspan="10" style="text-align: center; color: #777; padding: 20px;">No se encontraron tickets registrados a tu cuenta.</td></tr>`;
            return;
        }

        try {
            // Mapeamos los documentos evaluando de forma segura las subcolecciones
            const promesasChat = snapshot.docs.map(async (doc) => {
                const ticketData = doc.data();
                const ticketId = doc.id;
                let tieneMensajeNuevo = false;

                try {
                    // Consulta segura al último mensaje del chat técnico
                    const chatSnapshot = await db.collection("tickets")
                                                   .doc(ticketId)
                                                   .collection("chat")
                                                   .orderBy("fechaEnvio", "desc")
                                                   .limit(1)
                                                   .get();
                    
                    if (!chatSnapshot.empty) {
                        const ultimoMsgDoc = chatSnapshot.docs[0];
                        if (ultimoMsgDoc && ultimoMsgDoc.exists) {
                            const ultimoMsg = ultimoMsgDoc.data();
                            if (ultimoMsg && ultimoMsg.remitenteRol === "Administrador") {
                                tieneMensajeNuevo = true;
                            }
                        }
                    }
                } catch (chatErr) {
                    // Si falla la subcolección o no hay permisos aún, ignoramos el badge pero permitimos ver el ticket
                    console.warn(`No se pudo auditar el chat para el ticket ${ticketId}:`, chatErr);
                }

                return {
                    id: ticketId,
                    hasNewMessage: tieneMensajeNuevo,
                    ...ticketData
                };
            });

            ticketsLocales = await Promise.all(promesasChat);
            inyectarTicketsEnTabla(ticketsLocales);

        } catch (err) {
            console.error("Error en el procesamiento del mapa relacional:", err);
            tbody.innerHTML = `<tr><td colspan="10" style="text-align: center; color: #dc4c64; padding: 20px;">Error al procesar la lista de actividades.</td></tr>`;
        }

    }, (error) => {
        console.error("Error crítico de Firestore en Snapshot de Tickets:", error);
        tbody.innerHTML = `<tr><td colspan="10" style="text-align: center; color: #dc4c64; padding: 20px;">Error de seguridad o permisos al sincronizar los datos.</td></tr>`;
    });
}


// --- 5. FUNCIÓN AUXILIAR: PINTAR FILAS E INTEGRAR BADGES DE NOTIFICACIÓN ---
function inyectarTicketsEnTabla(listaDeTickets) {
    const tbody = document.getElementById("tablaTicketsCuerpo");
    if (!tbody) return;

    tbody.innerHTML = ""; 
    let index = 1;

    if (listaDeTickets.length === 0) {
        tbody.innerHTML = `<tr><td colspan="10" style="text-align: center; color: #777; padding: 20px;">No se encontraron tickets que coincidan con la búsqueda o tu cuenta.</td></tr>`;
        return;
    }

    listaDeTickets.forEach((ticket) => {
        const tr = document.createElement("tr");
        tr.style.cursor = "pointer";
        
        const badgeCondicion = ticket.condicion === 'Mantenimiento' ? 'badge-mantenimiento' : 'badge-funcional';
        const badgeUrgencia = ticket.urgente === 'Sí' ? 'badge-urgente' : 'badge-normal';
        const statusActual = ticket.status || "Abierto";

        // NOTIFICACIÓN PROFESIONAL: Si el motor detectó un mensaje del Administrador, genera una alerta visual
        let alertaMensajeHTML = "";
        if (ticket.hasNewMessage) {
            alertaMensajeHTML = `
                <span class="badge-notificacion-chat" style="background-color: #5c1424; color: white; padding: 3px 8px; border-radius: 20px; font-weight: bold; font-size: 10px; margin-left: 6px; display: inline-flex; align-items: center; gap: 4px; animation: pulseNotification 1.8s infinite; border: 1px solid #b8904c;">
                    <span style="width: 6px; height: 6px; background-color: #ff4d4d; border-radius: 50%; display: inline-block;"></span> 
                    Mensaje Nuevo
                </span>
                <style>
                    @keyframes pulseNotification {
                        0% { transform: scale(1); box-shadow: 0 0 0 0 rgba(92, 20, 36, 0.4); }
                        70% { transform: scale(1.03); box-shadow: 0 0 0 6px rgba(92, 20, 36, 0); }
                        100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(92, 20, 36, 0); }
                    }
                </style>
            `;
        }

        const esEditable = (statusActual.toLowerCase() === "abierto");

        const celdasBotonesHTML = esEditable
            ? `
                <button class='btn-action-t' style='background-color: #2c9faf; margin-right: 5px;' id="btnEditar-${ticket.id}" title="Editar ticket">
                    ✏️
                </button>
                <button class='btn-action-t' style='background-color: #dc4c64;' id="btnEliminar-${ticket.id}" title="Eliminar ticket">
                    🗑️
                </button>
              `
            : `<span style="font-size: 11px; color: #777; font-style: italic; font-weight: 500;">En atención 🔒</span>`;

        tr.innerHTML = `
            <td><strong>${index++}</strong></td>
            <td>${ticket.fechaPeticion || 'S/F'}</td>
            <td><span class="badge ${badgeUrgencia}">${ticket.urgente || 'No'}</span></td>
            <td>${ticket.tipo || ''}</td>
            <td>${ticket.marca || ''}</td>
            <td>${ticket.modelo || ''}</td>
            <td>${ticket.detalle || ''}</td>
            <td><span class="badge ${badgeCondicion}">${ticket.condicion || ''}</span></td>
            <td>
                <span class="badge badge-funcional" style="background-color: #2c9faf; color: white; padding: 4px 10px; border-radius: 4px; font-weight: bold; font-size: 11px;">
                    ${statusActual}
                </span>
                ${alertaMensajeHTML}
            </td>
            <td>${celdasBotonesHTML}</td>
        `;

        if (esEditable) {
            tr.querySelector(`#btnEditar-${ticket.id}`).addEventListener('click', (e) => {
                e.stopPropagation();
                prepararEdicionTicket(ticket.id, ticket.tipo, ticket.marca, ticket.modelo, ticket.serie, ticket.detalle, ticket.condicion, ticket.fechaPeticion, ticket.urgente);
            });

            tr.querySelector(`#btnEliminar-${ticket.id}`).addEventListener('click', (e) => {
                e.stopPropagation();
                eliminarTicket(ticket.id);
            });
        }

        tr.addEventListener('click', () => {
            activarChatDesdeUsuario(ticket);
        });

        tbody.appendChild(tr);
    

       
    });
}
// --- 6. ENLACE REACTIVO CON LA SUBCOLECCIÓN DE CHAT DESDE EL USUARIO ---
function activarChatDesdeUsuario(ticket) {
    if (desuscribirChatUser) desuscribirChatUser();

    document.getElementById('chatUsuarioTicketId').value = ticket.id;
    
    document.getElementById('chatUsuarioResumen').innerHTML = `
        <strong>Equipo en Revisión:</strong> ${ticket.tipo || 'Computadora'} ${ticket.marca || ''} (${ticket.modelo || ''})<br>
        <strong>Falla reportada:</strong> "${ticket.detalle || 'Sin detalle'}"
    `;

    // Escucha sincrónica en tiempo real de las burbujas de conversación
    desuscribirChatUser = db.collection("tickets")
        .doc(ticket.id)
        .collection("chat")
        .orderBy("fechaEnvio", "asc")
        .onSnapshot((snapshot) => {
            contenedorMsgsUser.innerHTML = "";

            if (snapshot.empty) {
                contenedorMsgsUser.innerHTML = `<em style="color: #aaa; text-align: center; display: block; margin-top: 15px;">No hay mensajes previos. El personal de Soporte Técnico iniciará el contacto por aquí.</em>`;
                return;
            }

            snapshot.forEach((doc) => {
                const msg = doc.data();
                const burbuja = document.createElement("div");
                
                burbuja.style.maxWidth = "75%";
                burbuja.style.padding = "8px 14px";
                burbuja.style.borderRadius = "8px";
                burbuja.style.fontSize = "13px";
                burbuja.style.lineHeight = "1.4";
                burbuja.style.display = "flex";
                burbuja.style.flexDirection = "column";

                // Estilos para diferenciar al Administrador (Gris) del Usuario (Guinda Municipal)
                if (msg.remitenteRol === "Administrador") {
                    burbuja.style.backgroundColor = "#eef2f3";
                    burbuja.style.color = "#333";
                    burbuja.style.alignSelf = "flex-start";
                    burbuja.style.border = "1px solid #ddd";
                    burbuja.style.borderBottomLeftRadius = "0";
                } else {
                    burbuja.style.backgroundColor = "#5c1424"; 
                    burbuja.style.color = "white";
                    burbuja.style.alignSelf = "flex-end";
                    burbuja.style.borderBottomRightRadius = "0";
                }

                let horaTexto = "S/H";
                if (msg.fechaEnvio) {
                    const date = msg.fechaEnvio.toDate();
                    horaTexto = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                }

                burbuja.innerHTML = `
                    <span>${msg.texto}</span>
                    <span style="font-size: 9px; margin-top: 4px; text-align: right; opacity: 0.7;">
                        ${msg.remitenteNombre} • ${horaTexto}
                    </span>
                `;
                contenedorMsgsUser.appendChild(burbuja);
            });

            contenedorMsgsUser.scrollTop = contenedorMsgsUser.scrollHeight;
        }, (error) => {
            console.error("Error al sincronizar el chat del usuario:", error);
        });

    panelChatUser.style.display = 'block';
    panelChatUser.scrollIntoView({ behavior: 'smooth' });
}

// --- 7. PERSISTENCIA: ENVIAR RESPUESTA DEL USUARIO A LA SUBCOLECCIÓN ---
formChatUser.addEventListener('submit', async (e) => {
    e.preventDefault();

    const ticketId = document.getElementById('chatUsuarioTicketId').value;
    const textoMensaje = document.getElementById('inputMensajeUsuario').value.trim();
    const correoUsuario = localStorage.getItem("userEmail");

    if (!ticketId || !textoMensaje) return;

    try {
        await db.collection("tickets").doc(ticketId).collection("chat").add({
            texto: textoMensaje,
            remitenteEmail: correoUsuario,
            remitenteNombre: "Usuario / Solicitante",
            remitenteRol: "Usuario",
            fechaEnvio: firebase.firestore.FieldValue.serverTimestamp()
        });

        formChatUser.reset();
    } catch (error) {
        console.error("Error al registrar el mensaje del usuario:", error);
        alert("No se pudo enviar la respuesta: " + error.message);
    }
});
// --- 8. FILTRAR MENÚ DESPLEGABLE: SOLO EQUIPOS DEL EMPLEADO LOGUEADO ---
function cargarEquiposDelUsuarioLogueado(emailUsuario) {
    const selectEquipo = document.getElementById("ticketTipo");
    if (!selectEquipo) return;

    selectEquipo.innerHTML = '<option value="">Cargando tus equipos asignados...</option>';
    const correoLimpio = (emailUsuario || "").trim().toLowerCase();

    db.collection("usuarios_encargados")
      .where("usuarioEmail", "==", correoLimpio)
      .get()
      .then(async (usuarioSnapshot) => {
          if (usuarioSnapshot.empty) {
              selectEquipo.innerHTML = '<option value="">Tu correo no está asignado a un Encargado</option>';
              return;
          }

          let nombreEmpleado = "";
          usuarioSnapshot.forEach((doc) => {
              nombreEmpleado = (doc.data().nombreCompleto || "").trim();
          });

          const mapaEquipos = new Map();

          // 1. Consulta por nombre del encargado (regla original)
          if (nombreEmpleado) {
              try {
                  const porNombreSnap = await db.collection("equipos")
                      .where("encargado", "==", nombreEmpleado)
                      .get();
                  porNombreSnap.docs.forEach(d => mapaEquipos.set(d.id, d.data()));
              } catch (errNombre) {
                  console.warn("Aviso al consultar por nombre:", errNombre);
              }
          }

          // 2. Consulta por correo del encargado (respaldo si cambió de nombre)
          try {
              const porCorreoSnap = await db.collection("equipos")
                  .where("encargadoEmail", "==", correoLimpio)
                  .get();
              porCorreoSnap.docs.forEach(d => mapaEquipos.set(d.id, d.data()));
          } catch (errCorreo) {
              console.warn("Aviso al consultar por correo:", errCorreo);
          }

          selectEquipo.innerHTML = '<option value="">-- Seleccione un Equipo de su Almacén --</option>';

          if (mapaEquipos.size === 0) {
              selectEquipo.innerHTML = '<option value="">No tienes equipos asignados a tu nombre</option>';
              return;
          }

          mapaEquipos.forEach((datos) => {
              const descripcion = `${datos.tipo || 'Equipo'} - ${datos.marca || ''} ${datos.modelo || ''} (S/N: ${datos.serie || 'S/S'})`;
              const option = document.createElement("option");
              option.value = datos.tipo;
              option.textContent = descripcion;
              option.setAttribute('data-marca', datos.marca || '');
              option.setAttribute('data-modelo', datos.modelo || '');
              option.setAttribute('data-serie', datos.serie || '');
              option.setAttribute('data-area', datos.area || '');
              option.setAttribute('data-departamento', datos.departamento || '');
              
              selectEquipo.appendChild(option);
          });
      }).catch((err) => {
          console.error("Error al cargar selector de equipos:", err);
          selectEquipo.innerHTML = '<option value="">Error: ' + err.message + '</option>';
      });
}


document.getElementById("ticketTipo").addEventListener("change", (e) => {
    const option = e.target.options[e.target.selectedIndex];
    if (!option || e.target.value === "") {
        document.getElementById("ticketMarca").value = "";
        document.getElementById("ticketModelo").value = "";
        document.getElementById("ticketSerie").value = "";
        return;
    }
    document.getElementById("ticketMarca").value = option.getAttribute('data-marca');
    document.getElementById("ticketModelo").value = option.getAttribute('data-modelo');
    document.getElementById("ticketSerie").value = option.getAttribute('data-serie');
});

// --- 9. PREPARAR EDICIÓN (PRESERVA LOS CAMPOS ANTERIORES) ---
window.prepararEdicionTicket = function(id, tipo, marca, modelo, serie, detalle, condicion, fechaPeticion, urgente) {
    modalTitulo.innerText = "Modificar Ticket de Mantenimiento";
    editDocId.value = id;

    document.getElementById('ticketTipo').value = tipo;
    document.getElementById('ticketMarca').value = marca;
    document.getElementById('ticketModelo').value = modelo;
    document.getElementById('ticketSerie').value = serie;
    document.getElementById('ticketDetalle').value = detalle;
    document.getElementById('ticketCondicion').value = condicion;
    document.getElementById('ticketFechaPeticion').value = fechaPeticion || "";
    document.getElementById('ticketUrgente').value = urgente || "No";

    modal.style.display = 'flex';
};

// --- 10. ELIMINACIÓN DE REGISTROS ---
window.eliminarTicket = function(id) {
    if (confirm("¿Está seguro de que desea eliminar este ticket de mantenimiento?")) {
        db.collection("tickets").doc(id).delete()
            .then(() => alert("Ticket eliminado correctamente."))
            .catch((error) => alert("Error al eliminar: " + error.message));
    }
};

// --- 11. LOGOUT INSTITUCIONAL ---
window.logout = async () => {
    try {
        await auth.signOut();
        localStorage.clear();
        window.location.href = "index.html";
    } catch (error) {
        alert("Error al cerrar sesión: " + error.message);
    }
};



// --- 12. INICIALIZADOR DE CARGA Y EVENTO DE BÚSQUEDA CON SEGURIDAD POR ROLES (CORREGIDO) ---
window.addEventListener('DOMContentLoaded', () => {
    const emailDisplay = document.getElementById("userEmailDisplay");
    const storedEmail = localStorage.getItem("userEmail");
    const storedRole = localStorage.getItem("userRole"); // Extraemos el rol guardado en el login
    const inputBuscar = document.getElementById("inputBuscar");

    // Vincula el rol del usuario con el archivo CSS de forma instantánea para reducir el menú
    if (storedRole) {
        document.documentElement.setAttribute('data-user-role', storedRole);
    }
        
    // A. CONTROL DE ACCESO ESTRICTO: Si no hay sesión iniciada, expulsa al login
    if (!storedEmail || !storedRole) {
        alert("Acceso denegado. Por favor inicia sesión.");
        window.location.href = "index.html";
        return;
    }

    // 🌟 NUEVO: DETECTOR INTELIGENTE PARA EL LOGOTIPO INSTITUCIONAL
    const logoBtn = document.getElementById("logoCalnaliLink");
    if (logoBtn) {
        logoBtn.addEventListener("click", () => {
            if (storedRole === "Encargado") {
                // Si es encargado, lo mantenemos seguro aquí sin parpadeos ni recargas invasivas hacia el menú general
                window.location.href = "ticket.html";
            } else if (storedRole === "Director" || storedRole === "Administrador") {
                // Si es Director o Admin, ellos sí tienen autorización de abrir el Dashboard General
                window.location.href = "menu.html";
            } else {
                window.location.href = "index.html";
            }
        });
    }

    // B. RESTRICCIONES DE INTERFAZ GRÁFICA (SIDEBAR) SEGÚN EL ROL DEL USUARIO
    if (storedRole === "Encargado") {
        // Si es Encargado, ocultamos de la barra lateral todas las secciones prohibidas
        const menusAocultar = document.querySelectorAll('.sidebar-nav, #seguridadMenuLink, #inventarioMenuLink, #dashboardMenuLink, #reportesMenuLink');
        menusAocultar.forEach(el => el.style.display = 'none');
    } else if (storedRole === "Director") {
        // Si es Director, puede ver Dashboard y Reportes, pero le ocultamos Seguridad e Inventario
        const segMenu = document.getElementById("seguridadMenuLink"); 
        const invMenu = document.getElementById("inventarioMenuLink");
        if (segMenu) segMenu.style.display = "none";
        if (invMenu) invMenu.style.display = "none";
    }
    


    // C. CONTINUAR CON LA CARGA INTEGRAL DE LA PÁGINA
    if (emailDisplay) emailDisplay.innerText = storedEmail;
    
    cargarTicketsDelUsuario(storedEmail);
    cargarEquiposDelUsuarioLogueado(storedEmail);
    
    // D. MOTOR DE BÚSQUEDA EXISTENTE (SE QUEDA IGUAL)
    if (inputBuscar) {
        inputBuscar.addEventListener("input", (e) => {
            const textoBusqueda = e.target.value.toLowerCase().trim();
            
            if (textoBusqueda === "") {
                inyectarTicketsEnTabla(ticketsLocales);
                return;
            }
            
            const ticketsFiltrados = ticketsLocales.filter((ticket) => {
                const tipo = (ticket.tipo || "").toLowerCase();
                const marca = (ticket.marca || "").toLowerCase();
                const modelo = (ticket.modelo || "").toLowerCase();
                const detalle = (ticket.detalle || "").toLowerCase();
                
                return tipo.includes(textoBusqueda) || 
                       marca.includes(textoBusqueda) || 
                       modelo.includes(textoBusqueda) || 
                       detalle.includes(textoBusqueda);
            });
            
            inyectarTicketsEnTabla(ticketsFiltrados);
        });
    }
});
