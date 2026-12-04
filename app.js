// Lógica principal de Despacho Rápido - Myriedesign
(function (root) {
    'use strict';

    const STORAGE_KEYS = {
        HISTORIAL: 'myriedesign_historial_v1',
        PLANTILLA: 'myriedesign_plantilla_v1',
        TELEFONO_PROPIO: 'myriedesign_telefono_propio_v1',
        TEMA: 'myriedesign_tema_v1'
    };

    const PLANTILLA_DEFAULT =
`Hola Sr./Sra. {{nombre}}, 👋

Su pedido ya fue enviado por la empresa *{{empresa}}* 📦.{{bloque_guia}}

Gracias por su compra! 🙏

Recuerde que es importante darle los cuidados adecuados a sus piezas:
❤️ Mantener limpias y secas.
❤️ Alejar de químicos (alcohol, perfumes, cremas, jabones).
❤️ Colocar cuando la piel esté seca.
❤️ No mojar ni usar en playa o piscinas.
❤️ Evitar hacer ejercicios con ellas.

De esta manera extenderá la vida útil y brillo de sus piezas ✨✨

Saludos, Myriedesign`;

    const PALABRAS_EXCLUIDAS = [
        'REM', 'REMITENTE', 'TRACKING', 'ORIGEN', 'PESO', 'KG', 'BS.', 'BOLIVARES',
        'COBRO EN DESTINO', 'RETIRAR POR OFICINA', 'ENVIO', 'GUIA', 'CUPON',
        'AV.', 'AVENIDA', 'CALLE', 'URB', 'URBANIZACION', 'SECTOR', 'EDIF', 'EDIFICIO',
        'LOCAL', 'PISO', 'APTO', 'CONJUNTO', 'RESIDENCIAS', 'CENTRO COMERCIAL', 'C.C.',
        'ESTADO', 'PARROQUIA', 'MUNICIPI', 'DIRECCION', 'AGENCIA', 'OFICINA', 'SUCURSAL',
        'FECHA', 'HORA', 'CONTENIDO', 'VALOR', 'SEGURO', 'TOTAL', 'SUBTOTAL', 'IVA',
        'RIF', 'NIT', 'FACTURA', 'CONTROL', 'TARIFA', 'FLETE', 'BULTOS', 'PIEZAS',
        'MRW', 'TEALCA', 'ZOOM', 'LAE', 'MYRIEDESIGN', 'MYRIED',
        'ACARIGUA', 'BARQUISIMETO', 'LECHERIA', 'CARACAS', 'VALENCIA', 'MARACAIBO',
        'MARACAY', 'BARCELONA', 'PUERTO LA CRUZ', 'MATURIN', 'CUMANA', 'MERIDA',
        'SAN CRISTOBAL', 'PUERTO ORDAZ', 'CIUDAD BOLIVAR', 'VALERA', 'CORO',
        'PUNTO FIJO', 'PORLAMAR', 'ANZOATEGUI', 'MIRANDA', 'CARABOBO', 'ZULIA',
        'LARA', 'ARAGUA', 'BOLIVAR', 'TACHIRA', 'SUCRE', 'MONAGAS', 'FALCON',
        'PORTUGUESA', 'TRUJILLO', 'BARINAS', 'GUARICO', 'APURE', 'YARACUY',
        'NUEVA ESPARTA', 'VARGAS', 'LA GUAIRA', 'DISTRITO CAPITAL'
    ];

    const CONECTORES_MINUSCULA = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'da', 'do', 'dos', 'van', 'von']);

    // --- Funciones puras (exportables para pruebas) ---

    function quitarAcentos(str) {
        return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }

    function formatearNombre(nombre) {
        const limpio = String(nombre || '').trim().replace(/\s+/g, ' ');
        if (!limpio) return '';
        return limpio
            .toLowerCase()
            .split(' ')
            .map((palabra, idx) => {
                if (idx > 0 && CONECTORES_MINUSCULA.has(palabra)) return palabra;
                return palabra.charAt(0).toUpperCase() + palabra.slice(1);
            })
            .join(' ');
    }

    function normalizarTelefonoLocal(valor) {
        let digitos = String(valor || '').replace(/\D/g, '');
        if (!digitos) return '';
        if (digitos.startsWith('58') && digitos.length === 12) {
            digitos = digitos.slice(2);
        }
        if (digitos.startsWith('0') && digitos.length === 11) {
            digitos = digitos.slice(1);
        }
        return digitos;
    }

    function normalizarTelefonoWhatsApp(valor) {
        let digitos = String(valor || '').replace(/\D/g, '');
        if (!digitos) return '';
        if (digitos.startsWith('00')) digitos = digitos.slice(2);
        if (digitos.startsWith('0') && digitos.length === 11) {
            digitos = '58' + digitos.slice(1);
        } else if (digitos.length === 10 && /^(414|424|412|416|426|2\d{2})/.test(digitos)) {
            digitos = '58' + digitos;
        }
        if (digitos.length < 10 || digitos.length > 15) return '';
        return digitos;
    }

    function repararDigitosOCR(fragmento) {
        return String(fragmento || '')
            .replace(/[OQ]/g, '0')
            .replace(/[Il|]/g, '1')
            .replace(/S/g, '5')
            .replace(/B/g, '8');
    }

    function extraerTelefonos(texto, telefonoPropio) {
        const regex = /(?:\+?58[\s\-./]*)?0?(414|424|412|416|426)(?:[\s\-./]*\d){7}/g;
        const lineas = String(texto || '').split('\n');
        const telefonosRemitente = new Set();
        const telefonosPrioritarios = [];
        const todos = [];

        const buscarEnTexto = (txt, destino) => {
            let match;
            regex.lastIndex = 0;
            while ((match = regex.exec(txt)) !== null) {
                const soloDigitos = match[0].replace(/\D/g, '');
                const local10 = soloDigitos.slice(-10);
                if (local10.length === 10 && !destino.includes(local10)) {
                    destino.push(local10);
                }
            }
        };

        for (const linea of lineas) {
            const lUp = quitarAcentos(linea).toUpperCase();
            const esRemitente = /\bREMITENTE\b|\bREM\s*[:.]/.test(lUp);
            const tieneEtiquetaTel = /\b(?:TLF|TEL|TELEF|TIF|CEL)[A-Z0-9.:;\s\-]*/.test(lUp);

            // Reparar confusiones típicas de OCR (O->0, I/l->1, S->5) en líneas de teléfono
            const textoParaBuscar = tieneEtiquetaTel
                ? lUp.replace(/(?:TLF|TEL|TELEF[O0]N[O0]?|TIF|CEL)[^\n]*/g, (seg) => repararDigitosOCR(seg))
                : lUp;

            const encontradosLinea = [];
            buscarEnTexto(textoParaBuscar, encontradosLinea);
            // Segundo intento con reparación completa si la línea tenía etiqueta de teléfono y no halló nada
            if (tieneEtiquetaTel && encontradosLinea.length === 0) {
                buscarEnTexto(repararDigitosOCR(lUp), encontradosLinea);
            }

            for (const t of encontradosLinea) {
                if (!todos.includes(t)) todos.push(t);
                if (esRemitente) {
                    telefonosRemitente.add(t);
                } else if (tieneEtiquetaTel && !telefonosPrioritarios.includes(t)) {
                    telefonosPrioritarios.push(t);
                }
            }
        }

        // Fallback global por si un número quedó partido o sin etiqueta
        buscarEnTexto(quitarAcentos(texto).toUpperCase(), todos);

        const propioNorm = normalizarTelefonoLocal(telefonoPropio);
        const excluir = (lista) => lista.filter(t => t !== propioNorm && !telefonosRemitente.has(t));

        const prioFiltrados = excluir(telefonosPrioritarios);
        if (prioFiltrados.length > 0) {
            const resto = excluir(todos).filter(t => !prioFiltrados.includes(t));
            return [...resto, ...prioFiltrados];
        }

        const todosFiltrados = excluir(todos);
        return todosFiltrados.length > 0 ? todosFiltrados : todos;
    }

    const RIFS_COURIER = ['00138953', '00180071', '30040548', '30816906', '00150188'];

    function esTelefonoORif(soloDigitos, setTelefonos) {
        if (!soloDigitos) return true;
        if (setTelefonos.has(soloDigitos.slice(-10))) return true;
        if (/^(?:58)?0?(?:414|424|412|416|426)\d{7}$/.test(soloDigitos)) return true;
        if (RIFS_COURIER.some(rif => soloDigitos.includes(rif))) return true;
        return false;
    }

    function extraerNumeroGuia(texto, telefonosDetectados) {
        const lineas = String(texto || '').split('\n').map(l => l.trim()).filter(Boolean);
        const setTelefonos = new Set((telefonosDetectados || []).map(t => t.replace(/\D/g, '')));
        const patrones = [
            /(?:(?:NRO\.?|NUM\.?|N[°ºO.]?)\s*(?:DE\s*)?)?(?:GU[IÍ]A|TRACKING|CUP[OÓ]N|ENV[IÍ]O|ORDEN|REFERENCIA)(?:\s*(?:NRO\.?|NUM\.?|N[°ºO.]?))?\s*[:#\-]?\s*([A-Z0-9](?:[A-Z0-9\-\s]{5,22})[A-Z0-9])/i,
            /(?:TRACKING|GU[IÍ]A)\s+([0-9][0-9\s\-]{6,20}[0-9])/i
        ];

        // Paso 1: búsqueda con etiqueta explícita (GUÍA, TRACKING, CUPÓN, ENVÍO...)
        for (let i = 0; i < lineas.length; i++) {
            const linea = lineas[i];
            for (const patron of patrones) {
                const m = linea.match(patron);
                if (m && m[1]) {
                    const candidato = m[1].replace(/\s+/g, '').replace(/^[-]+|[-]+$/g, '');
                    const soloDig = candidato.replace(/\D/g, '');
                    if (soloDig.length >= 6 && soloDig.length <= 20 && !esTelefonoORif(soloDig, setTelefonos)) {
                        return candidato.toUpperCase();
                    }
                }
            }
            // Si la etiqueta está sola en la línea y el código en la línea siguiente
            if (/^(?:N[°ºO.]?\s*DE\s*)?(?:GU[IÍ]A|TRACKING|CUP[OÓ]N)\s*[:#\-]?$/i.test(linea) && lineas[i + 1]) {
                const sig = lineas[i + 1].trim().match(/^([A-Z0-9][A-Z0-9\-\s]{5,22}[A-Z0-9])$/i);
                if (sig && sig[1]) {
                    const candidato = sig[1].replace(/\s+/g, '').replace(/^[-]+|[-]+$/g, '');
                    const soloDig = candidato.replace(/\D/g, '');
                    if (soloDig.length >= 6 && soloDig.length <= 20 && !esTelefonoORif(soloDig, setTelefonos)) {
                        return candidato.toUpperCase();
                    }
                }
            }
        }

        // Paso 2: número grande sin etiqueta (típico debajo del código de barras en la parte superior)
        for (let i = 0; i < lineas.length; i++) {
            const linea = lineas[i];
            const lineaUp = quitarAcentos(linea).toUpperCase();

            // Descartar líneas de teléfono, RIF, cédula, fecha o montos
            if (/\b(?:TLF|TEL|TELEFONO|CEL|RIF|NIT|CEDULA|C\.?I\.?|FECHA|HORA|FACTURA|CONTROL|TOTAL|SUBTOTAL|IVA|BS)\b/.test(lineaUp)) {
                continue;
            }
            if (/[VEJG]\s*-\s*\d{6,}/.test(lineaUp)) continue;
            if (/\b\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}\b/.test(lineaUp)) continue;

            // Buscar secuencia larga de 8 a 18 dígitos (permite espacios o guiones entre grupos)
            const coincidencias = lineaUp.match(/\b(?:[A-Z]{1,3}-)?\d(?:[\s\-]?\d){7,17}\b/g);
            if (!coincidencias) continue;

            for (const raw of coincidencias) {
                const candidato = raw.replace(/\s+/g, '').replace(/^[-]+|[-]+$/g, '');
                const soloDig = candidato.replace(/\D/g, '');
                if (soloDig.length >= 8 && soloDig.length <= 18 && !esTelefonoORif(soloDig, setTelefonos)) {
                    return candidato;
                }
            }
        }

        return '';
    }

    function limpiarNombreDestinatario(textoCrudo) {
        let limpio = quitarAcentos(textoCrudo).toUpperCase();
        // Quitar ruido inicial común de OCR (bordes de caja, guiones, puntos)
        limpio = limpio.replace(/^[\s|[\]{}().,;:\-_>•*]+/, '');
        // Quitar bloques entre paréntesis de RIF/CI/TEL (muy común en ZOOM: "(RIF/CI.V-12483900)")
        limpio = limpio.replace(/\([^)]*(?:RIF|CI|C\.I|CEDULA|TEL|TLF|V-|E-|J-|G-)[^)]*\)/g, ' ');
        // Quitar etiquetas de campo al inicio (tolerante a errores de OCR como OEST:, N0MBRE, DESTINATANO)
        limpio = limpio.replace(/^(?:[DO0]ESTINAT[A-Z0-9]{1,6}|[DO0]EST(?![A-Z])|N[O0]MBRE|CLIENTE|RECIBE|CONSIGNATARIO)\s*[:;.,\-]?\s*/g, '');
        // Cortar todo lo que venga desde cédula, RIF o teléfono hacia la derecha
        limpio = limpio.replace(/\b(?:RIF|CI|C\.I\.?|CEDULA|TLF|TEL|TELEF[O0]N[O0]?|TIF|CEL)\b.*$/g, '');
        // Cortar cédula con números o asteriscos (ej: V-10698821 o V-23****75)
        limpio = limpio.replace(/\b[VEJG]\s*[-.]?\s*[\d*]{4,}.*$/g, '');
        // Cortar celulares sueltos
        limpio = limpio.replace(/(?:\+?58[\s\-./]*)?0?(?:414|424|412|416|426)(?:[\s\-./]*\d){7}.*$/g, '');
        // Limpiar signos sobrantes
        limpio = limpio
            .replace(/[()\[\]{}:;_\\/|*#.,]+/g, ' ')
            .replace(/\s+\d+$/, '')
            .replace(/\s+/g, ' ')
            .trim();
        return limpio;
    }

    function esLineaExcluida(lineaSinAcentos) {
        if (lineaSinAcentos.length < 4 || /^\d+$/.test(lineaSinAcentos)) return true;
        return PALABRAS_EXCLUIDAS.some(p => {
            if (p.length <= 3 && !p.includes('.')) {
                return new RegExp(`\\b${p}\\b`).test(lineaSinAcentos);
            }
            return lineaSinAcentos.includes(p);
        });
    }

    function detectarEmpresa(textoMayus) {
        const textoCompacto = textoMayus.replace(/[^A-Z0-9]/g, '');
        const reglas = [
            {
                empresa: 'ZOOM',
                patrones: [
                    /\bZ[O0]{2}M\b/,
                    /\b200M\b/,
                    /GRUPO\s*ZOOM/,
                    /GROUP\s*ZOOM/,
                    /ZOOM\s*INTERNATIONAL/,
                    /ENCOMIENDAS\s*ZOOM/,
                    /ZOOM\.RED/,
                    /ZOOM\.COM/,
                    /ZOOMEX/,
                    /COD\.?\s*SEG\.?/,
                    /MONTO\s+A\s+COBRAR/,
                    /J[\-\s]?00138953/,
                    /00138953/
                ]
            },
            {
                empresa: 'TEALCA',
                patrones: [
                    /TEALCA/,
                    /TRANSFERENCIA\s+Y\s+ENLACE/,
                    /MOD\s+PAGO/,
                    /PESO\s+VOLUM/,
                    /RETIRO\s+POR\s+TIENDA/,
                    /J[\-\s]?00180071/,
                    /00180071/
                ]
            },
            {
                empresa: 'LAE',
                patrones: [
                    /\bLAE\b/,
                    /LIBERTY\s*EXPRESS/,
                    /J[\-\s]?30816906/,
                    /30816906/
                ]
            },
            {
                empresa: 'MRW',
                patrones: [
                    /\bMRW\b/,
                    /MRWVE/,
                    /MRW\.COM/,
                    /MENSAJEROS\s+RADIO/,
                    /ENSACADO\s+PARA/,
                    /CANT\.?\s*CUPONES/,
                    /PRECIO\s+CUP/,
                    /RETIRAR\s+POR\s+OFICINA/,
                    /TIPO\s*:\s*SOBRE/,
                    /J[\-\s]?30040548/,
                    /30040548/,
                    /J[\-\s]?00150188/
                ]
            }
        ];

        let mejorEmpresa = '';
        let mejorPuntaje = 0;

        for (const regla of reglas) {
            let puntaje = 0;
            for (const patron of regla.patrones) {
                if (patron.test(textoMayus) || patron.test(textoCompacto)) {
                    puntaje += 1;
                }
            }
            if (puntaje > mejorPuntaje) {
                mejorPuntaje = puntaje;
                mejorEmpresa = regla.empresa;
            }
        }

        return {
            empresa: mejorEmpresa || 'MRW',
            empresaDetectada: mejorPuntaje > 0
        };
    }

    function extraerNombresPorEmpresa(lineas, empresa) {
        const prioritarios = [];
        const secundarios = [];
        let esperarNombreEnSiguienteLinea = false;

        const agregar = (textoCrudo, esPrioritario) => {
            const limpio = limpiarNombreDestinatario(textoCrudo);
            if (limpio.length < 4 || /\d/.test(limpio)) return false;
            if (!(/[A-Z]{2,}\s+[A-Z]{2,}|[A-Z]{4,}/.test(limpio))) return false;
            // Si viene con etiqueta explícita (DEST:, DESTINATARIO:, NOMBRE), no rechazar apellidos
            // que coinciden con estados/ciudades venezolanas (ej: Lara, Bolívar, Miranda, Sucre, Vargas).
            if (esPrioritario) {
                if (/RETIRAR POR OFICINA|COBRO EN DESTINO|RETIRO POR TIENDA|MYRIED|MYRIEDESIGN|DIRECCION|AVENIDA|\bAV\.|\bCALLE\b/.test(limpio)) {
                    return false;
                }
            } else if (esLineaExcluida(limpio)) {
                return false;
            }
            const formateado = formatearNombre(limpio);
            if (esPrioritario) prioritarios.push(formateado);
            secundarios.push(formateado);
            return true;
        };

        for (let i = 0; i < lineas.length; i++) {
            const lUp = quitarAcentos(lineas[i]).toUpperCase().replace(/^[\s|[\]{}().,;:\-_>•*]+/, '');

            // Ignorar explícitamente líneas de remitente o dirección de entrega
            if (/^(?:REMITENTE\b|REM\s*[:.;]|ORIGEN\b|DESTINO\s*[:.;]|DIR\s*[:.;]|DIRECCION\b|ENTREGA\b)/.test(lUp)) {
                esperarNombreEnSiguienteLinea = false;
                continue;
            }

            // Regla específica TEALCA: línea "NOMBRE MARIA CHACIN" (tolerante a N0MBRE o texto antes)
            if (empresa === 'TEALCA' && /\bN[O0]MBRE\b/.test(lUp)) {
                const despuesNombre = lUp.slice(lUp.search(/\bN[O0]MBRE\b/));
                if (agregar(despuesNombre, true)) {
                    esperarNombreEnSiguienteLinea = false;
                    continue;
                }
            }

            // Regla específica ZOOM: línea "Destinatario: DANIEL PEREZ (RIF/CI.V-12483900)" (tolerante a OCR)
            if (empresa === 'ZOOM' && /\b[DO0]ESTINAT[A-Z0-9]{1,6}\b/.test(lUp)) {
                const despuesDest = lUp.slice(lUp.search(/\b[DO0]ESTINAT[A-Z0-9]{1,6}\b/));
                if (agregar(despuesDest, true)) {
                    esperarNombreEnSiguienteLinea = false;
                    continue;
                }
            }

            // Regla específica MRW: línea "DEST: WILMERIS LARA V-10698821 TLF:..." (sin confundir con DESTINO)
            if (empresa === 'MRW' && /\b[DO0]EST\s*[:;.,\-]/.test(lUp) && !/\bDESTINO\b/.test(lUp)) {
                const despuesDest = lUp.slice(lUp.search(/\b[DO0]EST\s*[:;.,\-]/));
                if (agregar(despuesDest, true)) {
                    esperarNombreEnSiguienteLinea = false;
                    continue;
                }
            }

            // Regla general con etiqueta de destinatario (evitando confundir "DESTINO:")
            const matchEtiqueta = lUp.match(/\b([DO0]ESTINAT[A-Z0-9]{1,6}|[DO0]EST(?![A-Z])|N[O0]MBRE|RECIBE|CONSIGNATARIO)\b/);
            if (matchEtiqueta && !/\bDESTINO\b/.test(lUp)) {
                const desdeEtiqueta = lUp.slice(matchEtiqueta.index);
                const ok = agregar(desdeEtiqueta, true);
                esperarNombreEnSiguienteLinea = !ok;
                continue;
            }

            if (esLineaExcluida(lUp)) {
                esperarNombreEnSiguienteLinea = false;
                continue;
            }

            if (esperarNombreEnSiguienteLinea) {
                agregar(lUp, true);
                esperarNombreEnSiguienteLinea = false;
            } else {
                agregar(lUp, false);
            }
        }

        return [...new Set(prioritarios.length > 0 ? prioritarios : secundarios)];
    }

    function analizarTextoGuia(texto, telefonoPropio) {
        const textoStr = String(texto || '');
        const textoMayus = quitarAcentos(textoStr).toUpperCase();
        const lineas = textoStr.split('\n').map(l => l.trim()).filter(l => l.length > 2);

        // 1. Empresa (por nombre, variantes OCR, textos propios de etiqueta y RIF)
        const { empresa, empresaDetectada } = detectarEmpresa(textoMayus);

        // 2. Teléfonos
        const telefonos = extraerTelefonos(textoMayus, telefonoPropio);
        const telefonoPrincipal = telefonos.length > 0 ? telefonos[telefonos.length - 1] : '';

        // 3. Número de guía
        const numeroGuia = extraerNumeroGuia(textoStr, telefonos);

        // 4. Nombres de destinatario (reglas específicas por empresa + respaldo general)
        const nombresUnicos = extraerNombresPorEmpresa(lineas, empresa);

        return {
            empresa,
            empresaDetectada,
            telefonoPrincipal,
            telefonos,
            numeroGuia,
            nombrePrincipal: nombresUnicos[0] || '',
            nombresSugeridos: nombresUnicos
        };
    }

    function construirMensajeWhatsApp({ nombre, empresa, numeroGuia, plantilla }) {
        const tpl = (plantilla && plantilla.trim()) ? plantilla : PLANTILLA_DEFAULT;
        const nombreFinal = formatearNombre(nombre) || 'Cliente';
        const guiaLimpia = String(numeroGuia || '').trim();
        const bloqueGuia = guiaLimpia ? `\nN° de guía: *${guiaLimpia}*` : '';

        return tpl
            .replace(/\{\{nombre\}\}/g, nombreFinal)
            .replace(/\{\{empresa\}\}/g, empresa || 'MRW')
            .replace(/\{\{guia\}\}/g, guiaLimpia)
            .replace(/\{\{bloque_guia\}\}/g, bloqueGuia);
    }

    function formatearFechaISO(fecha) {
        const d = fecha instanceof Date ? fecha : new Date(fecha);
        if (Number.isNaN(d.getTime())) return '';
        const anio = d.getFullYear();
        const mes = String(d.getMonth() + 1).padStart(2, '0');
        const dia = String(d.getDate()).padStart(2, '0');
        return `${anio}-${mes}-${dia}`;
    }

    function obtenerFechaISODesplazada(dias = 0, base = new Date()) {
        const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + dias);
        return formatearFechaISO(d);
    }

    function obtenerFechaISOItem(item) {
        if (!item) return '';
        if (typeof item.fechaISO === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.fechaISO)) {
            return item.fechaISO;
        }
        // Para registros antiguos sin fechaISO, usar el timestamp `id` (Date.now()) porque no depende del idioma del navegador
        if (typeof item.id === 'number' && Number.isFinite(item.id) && item.id > 1577836800000) {
            return formatearFechaISO(new Date(item.id));
        }
        if (typeof item.fecha === 'string') {
            const m = item.fecha.trim().match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
            if (m) {
                const a = Number(m[1]);
                const b = Number(m[2]);
                const anio = m[3].length === 2 ? `20${m[3]}` : m[3];
                const dia = String(b > 12 ? b : a).padStart(2, '0');
                const mes = String(b > 12 ? a : b).padStart(2, '0');
                return `${anio}-${mes}-${dia}`;
            }
        }
        return '';
    }

    function formatearFechaLegible(fechaISO) {
        const m = String(fechaISO || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return '';
        return `${m[3]}/${m[2]}/${m[1]}`;
    }

    function filtrarHistorialPorFecha(lista, fechaISO) {
        if (!Array.isArray(lista)) return [];
        if (!fechaISO) return lista.slice();
        return lista.filter((item) => obtenerFechaISOItem(item) === fechaISO);
    }

    function normalizarItemHistorial(item, indice = 0) {
        if (!item || typeof item !== 'object') return null;
        const nombre = typeof item.nombre === 'string' ? item.nombre.trim() : '';
        const numeroGuia = typeof item.numeroGuia === 'string' ? item.numeroGuia.trim() : '';
        const telefonoWA = typeof item.telefonoWA === 'string' ? item.telefonoWA.trim() : '';
        const empresa = typeof item.empresa === 'string' && item.empresa.trim()
            ? item.empresa.trim()
            : 'MRW';
        if (!nombre && !numeroGuia && !telefonoWA) return null;

        const fechaISO = obtenerFechaISOItem(item) || obtenerFechaISODesplazada(0);
        const idNum = typeof item.id === 'number' && Number.isFinite(item.id)
            ? item.id
            : Date.now() + indice;

        return {
            id: idNum,
            fecha: formatearFechaLegible(fechaISO) || (typeof item.fecha === 'string' ? item.fecha : ''),
            fechaISO,
            hora: typeof item.hora === 'string' && item.hora.trim() ? item.hora.trim() : '00:00',
            empresa,
            nombre: nombre || 'Cliente',
            telefonoWA,
            numeroGuia,
            mensaje: typeof item.mensaje === 'string' ? item.mensaje : '',
            tieneFoto: Boolean(item.tieneFoto)
        };
    }

    function claveDedupHistorial(item) {
        return [
            obtenerFechaISOItem(item),
            (item.telefonoWA || '').trim(),
            (item.nombre || '').trim().toLowerCase(),
            (item.numeroGuia || '').trim().toUpperCase()
        ].join('|');
    }

    function combinarHistoriales(actual, importado) {
        const base = Array.isArray(actual) ? actual.map((it, i) => normalizarItemHistorial(it, i)).filter(Boolean) : [];
        const entrantes = Array.isArray(importado) ? importado.map((it, i) => normalizarItemHistorial(it, i + 1000)).filter(Boolean) : [];

        const idsVistos = new Set(base.map((it) => it.id));
        const clavesVistas = new Set(base.map(claveDedupHistorial));
        const resultado = base.slice();
        let agregados = 0;

        for (const item of entrantes) {
            const clave = claveDedupHistorial(item);
            if (idsVistos.has(item.id) || clavesVistas.has(clave)) continue;
            idsVistos.add(item.id);
            clavesVistas.add(clave);
            resultado.push(item);
            agregados += 1;
        }

        resultado.sort((a, b) => {
            const cmpFecha = (b.fechaISO || '').localeCompare(a.fechaISO || '');
            if (cmpFecha !== 0) return cmpFecha;
            return (b.id || 0) - (a.id || 0);
        });

        return { lista: resultado.slice(0, 500), agregados };
    }

    // Exportar para Node (pruebas automatizadas)
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = {
            PLANTILLA_DEFAULT,
            formatearNombre,
            normalizarTelefonoLocal,
            normalizarTelefonoWhatsApp,
            extraerTelefonos,
            extraerNumeroGuia,
            detectarEmpresa,
            analizarTextoGuia,
            construirMensajeWhatsApp,
            formatearFechaISO,
            obtenerFechaISODesplazada,
            obtenerFechaISOItem,
            formatearFechaLegible,
            filtrarHistorialPorFecha,
            normalizarItemHistorial,
            combinarHistoriales
        };
        return;
    }

    // --- Lógica de interfaz en el navegador ---

    let archivoSeleccionado = null;
    let archivoCompartible = null;
    let urlImagenActual = '';
    let ocrWorker = null;
    let avisoInstalar = null;
    let mensajeEditadoManualmente = false;

    function esDispositivoIOS() {
        return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
            (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    }

    function crearArchivoCompartibleBasico(archivo) {
        if (!archivo) return null;
        const tipoValido = archivo.type && /^image\/(jpeg|png|gif|webp)$/i.test(archivo.type);
        if (tipoValido && /\.(jpe?g|png|gif|webp)$/i.test(archivo.name || '')) {
            return archivo;
        }
        const tipo = tipoValido ? archivo.type : 'image/jpeg';
        const ext = tipo === 'image/png' ? 'png' : 'jpg';
        return new File([archivo], `guia-myriedesign.${ext}`, { type: tipo });
    }

    // Genera un JPEG limpio, con orientación aplicada y tamaño ligero para Web Share API
    function generarJpegCompartible(dataUrl) {
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                try {
                    const maxLado = 2000;
                    let ancho = img.naturalWidth || img.width;
                    let alto = img.naturalHeight || img.height;
                    if (ancho > maxLado || alto > maxLado) {
                        const escala = maxLado / Math.max(ancho, alto);
                        ancho = Math.round(ancho * escala);
                        alto = Math.round(alto * escala);
                    }
                    const canvas = document.createElement('canvas');
                    canvas.width = ancho;
                    canvas.height = alto;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0, ancho, alto);
                    canvas.toBlob((blob) => {
                        if (!blob) {
                            resolve(null);
                            return;
                        }
                        resolve(new File([blob], 'guia-myriedesign.jpg', { type: 'image/jpeg' }));
                    }, 'image/jpeg', 0.9);
                } catch (_) {
                    resolve(null);
                }
            };
            img.onerror = () => resolve(null);
            img.src = dataUrl;
        });
    }

    const $ = (id) => document.getElementById(id);

    function mostrarToast(texto, tipo = 'info') {
        const contenedor = $('toastContainer');
        if (!contenedor) return;
        const toast = document.createElement('div');
        toast.className = `toast ${tipo === 'error' ? 'toast-error' : tipo === 'success' ? 'toast-success' : ''}`;
        toast.textContent = texto;
        contenedor.appendChild(toast);
        setTimeout(() => {
            toast.remove();
        }, 3200);
    }

    function obtenerPlantillaGuardada() {
        return localStorage.getItem(STORAGE_KEYS.PLANTILLA) || PLANTILLA_DEFAULT;
    }

    function obtenerTelefonoPropio() {
        return localStorage.getItem(STORAGE_KEYS.TELEFONO_PROPIO) || '';
    }

    function actualizarVistaPreviaMensaje(forzar = false) {
        if (mensajeEditadoManualmente && !forzar) return;
        const area = $('mensajePreview');
        if (!area) return;
        area.value = construirMensajeWhatsApp({
            nombre: $('nombreCliente').value,
            empresa: $('empresa').value,
            numeroGuia: $('numeroGuia').value,
            plantilla: obtenerPlantillaGuardada()
        });
    }

    // Preprocesamiento en Canvas:
    // - modoRescate=false: escala de grises + contraste suave (flujo principal intacto)
    // - modoRescate=true: filtro de enfoque (sharpen 3x3) + alto contraste para fotos borrosas
    function preprocesarImagenParaOCR(dataUrl, modoRescate = false) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => {
                const anchoObjetivo = modoRescate ? 2000 : 1800;
                let ancho = img.naturalWidth || img.width;
                let alto = img.naturalHeight || img.height;

                // Escalar fotos muy grandes hacia abajo y fotos pequeñas hacia arriba para mejorar OCR en letra pequeña
                if (ancho > anchoObjetivo || ancho < 1200) {
                    const escala = anchoObjetivo / ancho;
                    ancho = Math.round(ancho * escala);
                    alto = Math.round(alto * escala);
                }

                const canvas = document.createElement('canvas');
                canvas.width = ancho;
                canvas.height = alto;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                ctx.imageSmoothingEnabled = true;
                ctx.imageSmoothingQuality = 'high';
                ctx.drawImage(img, 0, 0, ancho, alto);

                const imgData = ctx.getImageData(0, 0, ancho, alto);
                const datos = imgData.data;

                // Convertir a escala de grises
                const grises = new Uint8ClampedArray(ancho * alto);
                for (let i = 0, p = 0; i < datos.length; i += 4, p++) {
                    grises[p] = Math.round(0.299 * datos[i] + 0.587 * datos[i + 1] + 0.114 * datos[i + 2]);
                }

                if (modoRescate) {
                    // Filtro de nitidez (sharpen 3x3) + estiramiento de contraste para rescatar texto borroso
                    const contrastados = new Uint8ClampedArray(ancho * alto);
                    const contrasteAlto = 1.65;
                    const intercepcionAlta = 128 * (1 - contrasteAlto);

                    for (let y = 1; y < alto - 1; y++) {
                        for (let x = 1; x < ancho - 1; x++) {
                            const idx = y * ancho + x;
                            const val =
                                5 * grises[idx] -
                                grises[idx - 1] -
                                grises[idx + 1] -
                                grises[idx - ancho] -
                                grises[idx + ancho];
                            const ajustado = val * contrasteAlto + intercepcionAlta;
                            contrastados[idx] = Math.max(0, Math.min(255, ajustado));
                        }
                    }

                    for (let i = 0, p = 0; i < datos.length; i += 4, p++) {
                        const v = contrastados[p] || grises[p];
                        datos[i] = v;
                        datos[i + 1] = v;
                        datos[i + 2] = v;
                    }
                } else {
                    const contraste = 1.22; // Contraste suave para no romper letra térmica delgada ni matriz de puntos
                    const intercepcion = 128 * (1 - contraste);
                    for (let i = 0, p = 0; i < datos.length; i += 4, p++) {
                        const ajustado = Math.max(0, Math.min(255, grises[p] * contraste + intercepcion));
                        datos[i] = ajustado;
                        datos[i + 1] = ajustado;
                        datos[i + 2] = ajustado;
                    }
                }

                ctx.putImageData(imgData, 0, 0);
                resolve(canvas.toDataURL('image/jpeg', 0.92));
            };
            img.onerror = () => reject(new Error('No se pudo cargar la imagen para procesarla.'));
            img.src = dataUrl;
        });
    }

    async function obtenerWorkerOCR(onProgress) {
        if (typeof Tesseract === 'undefined') {
            throw new Error('El motor OCR no está disponible sin conexión en la primera carga.');
        }
        if (!ocrWorker) {
            ocrWorker = await Tesseract.createWorker('spa', 1, {
                logger: (m) => {
                    if (onProgress) onProgress(m);
                }
            });
        }
        return ocrWorker;
    }

    function actualizarProgresoOCR(texto, porcentaje) {
        const estado = $('estadoLectura');
        const barra = $('progresoOCR');
        const track = $('progresoTrack');
        if (estado) estado.textContent = texto;
        if (barra && track) {
            if (typeof porcentaje === 'number') {
                track.classList.remove('hidden');
                barra.style.width = `${Math.max(5, Math.min(100, porcentaje))}%`;
            } else {
                track.classList.add('hidden');
                barra.style.width = '0%';
            }
        }
    }

    async function procesarGuiaInteligente(event) {
        let archivo = event.target.files && event.target.files[0];
        if (!archivo) return;

        $('telefonoCliente').value = '';
        $('nombreCliente').value = '';
        $('numeroGuia').value = '';
        $('selectorRapidoContainer').classList.add('hidden');
        $('selectorTelefonosContainer').classList.add('hidden');
        $('avisoEmpresa').classList.add('hidden');
        $('ocrDebugBox').classList.add('hidden');
        $('textoOCRCrudo').textContent = '';
        mensajeEditadoManualmente = false;

        $('previewBox').classList.remove('hidden');
        actualizarProgresoOCR('🔄 Preparando imagen...', 10);

        const esHeic = archivo.name.toLowerCase().endsWith('.heic') ||
            archivo.name.toLowerCase().endsWith('.heif') ||
            archivo.type === 'image/heic' ||
            archivo.type === 'image/heif';

        if (esHeic) {
            if (typeof heic2any === 'undefined') {
                actualizarProgresoOCR('⚠️ No se pudo cargar el conversor HEIC (revisa tu conexión).', null);
                mostrarToast('No se pudo convertir la foto HEIC sin conexión.', 'error');
                return;
            }
            try {
                actualizarProgresoOCR('🔄 Convirtiendo foto de iPhone...', 20);
                const resultadoHeic = await heic2any({
                    blob: archivo,
                    toType: 'image/jpeg',
                    quality: 0.85
                });
                const blobFinal = Array.isArray(resultadoHeic) ? resultadoHeic[0] : resultadoHeic;
                archivo = new File(
                    [blobFinal],
                    archivo.name.replace(/\.[^/.]+$/, '.jpg'),
                    { type: 'image/jpeg' }
                );
            } catch (e) {
                console.error('Error convirtiendo HEIC:', e);
                actualizarProgresoOCR('⚠️ Error al convertir la foto HEIC.', null);
                mostrarToast('No se pudo convertir esta foto HEIC. Intenta con otra captura.', 'error');
                return;
            }
        }

        archivoSeleccionado = archivo;
        archivoCompartible = crearArchivoCompartibleBasico(archivo);

        const lector = new FileReader();
        lector.onload = async function (e) {
            urlImagenActual = e.target.result;
            $('imagenPrevia').src = urlImagenActual;
            $('imagenModal').src = urlImagenActual;

            // Preparar JPEG limpio en memoria para que Compartir foto sea instantáneo y compatible en iOS/Android
            const archivoCapturado = archivo;
            generarJpegCompartible(urlImagenActual).then((jpegLimpio) => {
                if (jpegLimpio && archivoSeleccionado === archivoCapturado) {
                    archivoCompartible = jpegLimpio;
                }
            });

            try {
                actualizarProgresoOCR('✨ Optimizando contraste...', 30);
                const imagenProcesada = await preprocesarImagenParaOCR(urlImagenActual);

                actualizarProgresoOCR('🔍 Leyendo guía con IA...', 40);
                const worker = await obtenerWorkerOCR((m) => {
                    if (m.status === 'recognizing text') {
                        const porc = Math.round(40 + m.progress * 55);
                        actualizarProgresoOCR(`🔍 Leyendo texto... ${Math.round(m.progress * 100)}%`, porc);
                    }
                });

                const resultado = await worker.recognize(imagenProcesada);
                let textoCrudo = (resultado.data && resultado.data.text) ? resultado.data.text.trim() : '';
                const telefonoPropio = obtenerTelefonoPropio();
                const datos = analizarTextoGuia(textoCrudo, telefonoPropio);

                // Segunda pasada de rescate SOLO si faltó el teléfono o el nombre (sin alterar lo ya detectado)
                if (!datos.telefonoPrincipal || !datos.nombrePrincipal) {
                    actualizarProgresoOCR('🔎 Imagen borrosa: aplicando enfoque de rescate...', 82);
                    const imagenRescate = await preprocesarImagenParaOCR(urlImagenActual, true);
                    const resultadoRescate = await worker.recognize(imagenRescate);
                    const textoRescate = (resultadoRescate.data && resultadoRescate.data.text) ? resultadoRescate.data.text.trim() : '';

                    if (textoRescate) {
                        const datosRescate = analizarTextoGuia(textoRescate, telefonoPropio);
                        if (!datos.empresaDetectada && datosRescate.empresaDetectada) {
                            datos.empresa = datosRescate.empresa;
                            datos.empresaDetectada = true;
                        }
                        if (!datos.numeroGuia && datosRescate.numeroGuia) {
                            datos.numeroGuia = datosRescate.numeroGuia;
                        }
                        if (!datos.telefonoPrincipal && datosRescate.telefonoPrincipal) {
                            datos.telefonoPrincipal = datosRescate.telefonoPrincipal;
                            datos.telefonos = datosRescate.telefonos;
                        }
                        if (!datos.nombrePrincipal && datosRescate.nombrePrincipal) {
                            datos.nombrePrincipal = datosRescate.nombrePrincipal;
                            datos.nombresSugeridos = datosRescate.nombresSugeridos;
                        }
                        textoCrudo = textoCrudo
                            ? `${textoCrudo}\n\n--- RESCATE ENFOQUE ---\n${textoRescate}`
                            : textoRescate;
                    }
                }

                if (textoCrudo) {
                    $('textoOCRCrudo').textContent = textoCrudo;
                    $('ocrDebugBox').classList.remove('hidden');
                }

                aplicarDatosDetectados(datos);
                actualizarProgresoOCR('✅ ¡Guía leída con éxito!', 100);
                setTimeout(() => actualizarProgresoOCR('✅ ¡Guía leída con éxito!', null), 800);
            } catch (error) {
                console.error('Error en OCR:', error);
                // Reiniciar worker si se corrompió
                if (ocrWorker) {
                    try { await ocrWorker.terminate(); } catch (_) {}
                    ocrWorker = null;
                }
                actualizarProgresoOCR('⚠️ No se pudo leer la guía. Puedes llenar o dictar los datos.', null);
                mostrarToast('Error leyendo la imagen. Revisa la iluminación o dicta los datos.', 'error');
            }
        };
        lector.readAsDataURL(archivo);
    }

    function aplicarDatosDetectados(datos) {
        if (datos.empresaDetectada) {
            $('empresa').value = datos.empresa;
            $('avisoEmpresa').classList.add('hidden');
        } else {
            $('avisoEmpresa').classList.remove('hidden');
        }

        if (datos.numeroGuia) {
            $('numeroGuia').value = datos.numeroGuia;
        }

        if (datos.telefonoPrincipal) {
            $('telefonoCliente').value = datos.telefonoPrincipal;
        }

        const selectTlf = $('listaTelefonos');
        if (datos.telefonos.length > 1) {
            selectTlf.innerHTML = '<option value="">-- Selecciona el teléfono correcto --</option>';
            datos.telefonos.forEach((tlf) => {
                const opt = document.createElement('option');
                opt.value = tlf;
                opt.textContent = `0${tlf.slice(0, 3)}-${tlf.slice(3, 6)}-${tlf.slice(6)}`;
                selectTlf.appendChild(opt);
            });
            $('selectorTelefonosContainer').classList.remove('hidden');
        } else {
            $('selectorTelefonosContainer').classList.add('hidden');
        }

        if (datos.nombresSugeridos.length > 0) {
            $('nombreCliente').value = datos.nombrePrincipal;
            const selectSug = $('listaSugerencias');
            selectSug.innerHTML = '<option value="">-- Selecciona el destinatario correcto --</option>';
            datos.nombresSugeridos.forEach((op) => {
                const opt = document.createElement('option');
                opt.value = op;
                opt.textContent = op;
                selectSug.appendChild(opt);
            });
            $('selectorRapidoContainer').classList.remove('hidden');
        } else {
            $('selectorRapidoContainer').classList.add('hidden');
        }

        actualizarVistaPreviaMensaje(true);
    }

    function seleccionarSugerencia(select) {
        if (select.value) {
            $('nombreCliente').value = select.value;
            actualizarVistaPreviaMensaje();
        }
    }

    function seleccionarTelefono(select) {
        if (select.value) {
            $('telefonoCliente').value = select.value;
        }
    }

    // Dictado por voz con indicador visual en el botón
    function dictarVoz(idCampo, boton) {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            mostrarToast('Tu navegador no soporta dictado por voz.', 'error');
            return;
        }

        const reconocimiento = new SpeechRecognition();
        reconocimiento.lang = 'es-VE';
        reconocimiento.interimResults = false;
        reconocimiento.maxAlternatives = 1;

        const inputDestino = $(idCampo);
        const textoBtnOriginal = boton ? boton.textContent : '🎤';

        if (boton) {
            boton.classList.add('recording');
            boton.textContent = '🔴';
        }
        mostrarToast('🎤 Escuchando... habla ahora');

        const restaurarBoton = () => {
            if (boton) {
                boton.classList.remove('recording');
                boton.textContent = textoBtnOriginal;
            }
        };

        reconocimiento.onresult = function (event) {
            let textoDictado = event.results[0][0].transcript;
            if (idCampo === 'telefonoCliente') {
                textoDictado = normalizarTelefonoLocal(textoDictado);
            } else if (idCampo === 'nombreCliente') {
                textoDictado = formatearNombre(textoDictado);
            } else {
                textoDictado = textoDictado.toUpperCase().replace(/\s+/g, '');
            }
            inputDestino.value = textoDictado;
            actualizarVistaPreviaMensaje();
            restaurarBoton();
        };

        reconocimiento.onerror = function (event) {
            console.error('Error de voz:', event.error);
            restaurarBoton();
            mostrarToast('No se pudo reconocer la voz. Intenta de nuevo.', 'error');
        };

        reconocimiento.onend = restaurarBoton;
        reconocimiento.start();
    }

    function obtenerDatosFormulario() {
        const empresa = $('empresa').value;
        const nombre = formatearNombre($('nombreCliente').value) || 'Cliente';
        const numeroGuia = $('numeroGuia').value.trim();
        const telefonoRaw = $('telefonoCliente').value.trim();
        const telefonoWA = normalizarTelefonoWhatsApp(telefonoRaw);
        const mensaje = $('mensajePreview').value.trim() || construirMensajeWhatsApp({
            nombre,
            empresa,
            numeroGuia,
            plantilla: obtenerPlantillaGuardada()
        });

        return { empresa, nombre, numeroGuia, telefonoRaw, telefonoWA, mensaje };
    }

    function enviarWhatsApp() {
        const datos = obtenerDatosFormulario();
        if (!datos.telefonoWA) {
            mostrarToast('Verifica el teléfono del destinatario (mínimo 10 dígitos).', 'error');
            $('telefonoCliente').focus();
            return;
        }

        registrarEnHistorial(datos);
        const urlWhatsApp = `https://wa.me/${datos.telefonoWA}?text=${encodeURIComponent(datos.mensaje)}`;
        window.open(urlWhatsApp, '_blank');
    }

    function copiarTextoEnSegundoPlano(texto) {
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(texto).catch(() => {});
            }
        } catch (_) {}
    }

    function descargarFotoLocal(archivo, datos) {
        const slug = (datos.numeroGuia || datos.nombre || 'envio')
            .toString()
            .replace(/[^a-zA-Z0-9_-]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 32) || 'envio';
        const url = URL.createObjectURL(archivo);
        const enlace = document.createElement('a');
        enlace.href = url;
        enlace.download = `guia-${(datos.empresa || 'myriedesign').toLowerCase()}-${slug}.jpg`;
        document.body.appendChild(enlace);
        enlace.click();
        enlace.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function tieneDatosParaHistorial() {
        return Boolean(
            $('nombreCliente').value.trim() ||
            $('numeroGuia').value.trim() ||
            $('telefonoCliente').value.trim()
        );
    }

    async function compartirFotoYMensaje() {
        const datos = obtenerDatosFormulario();
        const foto = archivoCompartible || crearArchivoCompartibleBasico(archivoSeleccionado);

        if (!foto) {
            mostrarToast('Primero toma o sube una foto de la guía.', 'error');
            return;
        }

        if (navigator.share) {
            const puedeSoloFoto = typeof navigator.canShare === 'function'
                ? navigator.canShare({ files: [foto] })
                : true;

            if (puedeSoloFoto) {
                const esIOS = esDispositivoIOS();
                const shareConTexto = { files: [foto], text: datos.mensaje };
                const puedeFotoYTexto = !esIOS && (
                    typeof navigator.canShare !== 'function' ||
                    navigator.canShare(shareConTexto)
                );

                // En Android/Chrome intenta foto + mensaje juntos
                if (puedeFotoYTexto) {
                    try {
                        await navigator.share(shareConTexto);
                        if (tieneDatosParaHistorial()) registrarEnHistorial(datos);
                        mostrarToast('✅ Foto y mensaje compartidos.', 'success');
                        return;
                    } catch (err) {
                        if (err && err.name === 'AbortError') return;
                        console.warn('Web Share (foto + texto) falló, intentando solo foto:', err);
                    }
                }

                // En iOS (donde pasar text + files hace que WhatsApp descarte la foto)
                // o si foto + texto falló: comparte solo la foto y deja el texto copiado
                copiarTextoEnSegundoPlano(datos.mensaje);
                try {
                    await navigator.share({ files: [foto] });
                    if (tieneDatosParaHistorial()) registrarEnHistorial(datos);
                    mostrarToast('✅ Foto compartida. Mensaje copiado para pegar.', 'success');
                    return;
                } catch (err) {
                    if (err && err.name === 'AbortError') return;
                    console.warn('Web Share (solo foto) falló:', err);
                }
            }
        }

        // Respaldo para navegadores sin Web Share de archivos (ej. escritorio)
        descargarFotoLocal(foto, datos);
        await copiarMensaje();
        if (tieneDatosParaHistorial()) registrarEnHistorial(datos);
        mostrarToast('📥 Tu navegador no comparte fotos directo: foto descargada y mensaje copiado.');
    }

    async function copiarMensaje() {
        const { mensaje } = obtenerDatosFormulario();
        try {
            await navigator.clipboard.writeText(mensaje);
            mostrarToast('📋 Mensaje copiado al portapapeles.', 'success');
        } catch (_) {
            const area = $('mensajePreview');
            area.select();
            document.execCommand('copy');
            mostrarToast('📋 Mensaje copiado.', 'success');
        }
    }

    function nuevaGuia() {
        archivoSeleccionado = null;
        archivoCompartible = null;
        urlImagenActual = '';
        mensajeEditadoManualmente = false;
        $('fotoCamara').value = '';
        $('fotoGaleria').value = '';
        $('nombreCliente').value = '';
        $('telefonoCliente').value = '';
        $('numeroGuia').value = '';
        $('previewBox').classList.add('hidden');
        $('selectorRapidoContainer').classList.add('hidden');
        $('selectorTelefonosContainer').classList.add('hidden');
        $('avisoEmpresa').classList.add('hidden');
        $('ocrDebugBox').classList.add('hidden');
        $('textoOCRCrudo').textContent = '';
        actualizarVistaPreviaMensaje(true);
        mostrarToast('✨ Listo para la siguiente guía.');
    }

    // --- Navegación por pestañas ---

    let pestanaActiva = 'registrar';

    function cambiarPestana(tab) {
        const destino = tab === 'envios' ? 'envios' : 'registrar';
        pestanaActiva = destino;

        const panelRegistrar = $('tabPanelRegistrar');
        const panelEnvios = $('tabPanelEnvios');
        if (panelRegistrar) panelRegistrar.classList.toggle('hidden', destino !== 'registrar');
        if (panelEnvios) panelEnvios.classList.toggle('hidden', destino !== 'envios');

        document.querySelectorAll('.app-tab[data-tab]').forEach((btn) => {
            const esActiva = btn.getAttribute('data-tab') === destino;
            btn.classList.toggle('active', esActiva);
            btn.setAttribute('aria-selected', esActiva ? 'true' : 'false');
        });

        if (destino === 'envios') {
            renderizarHistorial();
        }

        if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
            window.scrollTo({ top: 0, behavior: 'instant' });
        }
    }

    // --- Almacenamiento de fotos de guías en IndexedDB ---

    const FOTOS_DB_NAME = 'myriedesign_fotos_db';
    const FOTOS_STORE_NAME = 'guias';
    let fotosDbPromise = null;

    function abrirDBFotos() {
        if (typeof indexedDB === 'undefined') return Promise.resolve(null);
        if (fotosDbPromise) return fotosDbPromise;
        fotosDbPromise = new Promise((resolve) => {
            try {
                const req = indexedDB.open(FOTOS_DB_NAME, 1);
                req.onupgradeneeded = (e) => {
                    const db = e.target.result;
                    if (!db.objectStoreNames.contains(FOTOS_STORE_NAME)) {
                        db.createObjectStore(FOTOS_STORE_NAME, { keyPath: 'id' });
                    }
                };
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => resolve(null);
            } catch (_) {
                resolve(null);
            }
        });
        return fotosDbPromise;
    }

    function obtenerNube() {
        return root.NubeMyriedesign || null;
    }

    async function guardarFotoHistorialDB(id, dataUrl, sincronizarNube = true) {
        if (!dataUrl || id === null || id === undefined) return false;
        if (sincronizarNube) {
            const nube = obtenerNube();
            if (nube && nube.obtenerUsuario()) {
                nube.guardarFoto(id, dataUrl);
            }
        }
        const db = await abrirDBFotos();
        if (!db) return false;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(FOTOS_STORE_NAME, 'readwrite');
                tx.objectStore(FOTOS_STORE_NAME).put({
                    id: Number(id),
                    dataUrl,
                    guardadoEn: Date.now()
                });
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => resolve(false);
            } catch (_) {
                resolve(false);
            }
        });
    }

    async function obtenerFotoHistorialDB(id) {
        const db = await abrirDBFotos();
        let local = '';
        if (db) {
            local = await new Promise((resolve) => {
                try {
                    const tx = db.transaction(FOTOS_STORE_NAME, 'readonly');
                    const req = tx.objectStore(FOTOS_STORE_NAME).get(Number(id));
                    req.onsuccess = () => resolve(req.result && req.result.dataUrl ? req.result.dataUrl : '');
                    req.onerror = () => resolve('');
                } catch (_) {
                    resolve('');
                }
            });
        }
        if (local) return local;
        const nube = obtenerNube();
        if (nube && nube.obtenerUsuario()) {
            const remota = await nube.obtenerFoto(id);
            if (remota) {
                guardarFotoHistorialDB(id, remota, false);
                return remota;
            }
        }
        return '';
    }

    async function eliminarFotoHistorialDB(id) {
        const nube = obtenerNube();
        if (nube && nube.obtenerUsuario()) {
            nube.eliminarFoto(id);
        }
        const db = await abrirDBFotos();
        if (!db) return;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(FOTOS_STORE_NAME, 'readwrite');
                tx.objectStore(FOTOS_STORE_NAME).delete(Number(id));
                tx.oncomplete = () => resolve();
                tx.onerror = () => resolve();
            } catch (_) {
                resolve();
            }
        });
    }

    async function eliminarVariasFotosHistorialDB(ids) {
        if (!Array.isArray(ids) || ids.length === 0) return;
        const nube = obtenerNube();
        if (nube && nube.obtenerUsuario()) {
            nube.eliminarVariasFotos(ids);
        }
        const db = await abrirDBFotos();
        if (!db) return;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(FOTOS_STORE_NAME, 'readwrite');
                const store = tx.objectStore(FOTOS_STORE_NAME);
                ids.forEach((id) => store.delete(Number(id)));
                tx.oncomplete = () => resolve();
                tx.onerror = () => resolve();
            } catch (_) {
                resolve();
            }
        });
    }

    async function limpiarTodasFotosHistorialDB() {
        const db = await abrirDBFotos();
        if (!db) return;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(FOTOS_STORE_NAME, 'readwrite');
                tx.objectStore(FOTOS_STORE_NAME).clear();
                tx.oncomplete = () => resolve();
                tx.onerror = () => resolve();
            } catch (_) {
                resolve();
            }
        });
    }

    async function obtenerTodasFotosHistorialDB() {
        const db = await abrirDBFotos();
        let mapa = {};
        if (db) {
            mapa = await new Promise((resolve) => {
                try {
                    const tx = db.transaction(FOTOS_STORE_NAME, 'readonly');
                    const req = tx.objectStore(FOTOS_STORE_NAME).getAll();
                    req.onsuccess = () => {
                        const res = {};
                        const filas = Array.isArray(req.result) ? req.result : [];
                        filas.forEach((fila) => {
                            if (fila && fila.id !== undefined && fila.dataUrl) {
                                res[String(fila.id)] = fila.dataUrl;
                            }
                        });
                        resolve(res);
                    };
                    req.onerror = () => resolve({});
                } catch (_) {
                    resolve({});
                }
            });
        }
        const nube = obtenerNube();
        if (nube && nube.obtenerUsuario()) {
            const remotas = await nube.obtenerTodasFotos();
            return { ...remotas, ...mapa };
        }
        return mapa;
    }

    function comprimirDataUrlParaHistorial(dataUrl) {
        return new Promise((resolve) => {
            if (!dataUrl) {
                resolve('');
                return;
            }
            const img = new Image();
            img.onload = () => {
                try {
                    const maxLado = 1280;
                    let ancho = img.naturalWidth || img.width;
                    let alto = img.naturalHeight || img.height;
                    if (ancho > maxLado || alto > maxLado) {
                        const escala = maxLado / Math.max(ancho, alto);
                        ancho = Math.round(ancho * escala);
                        alto = Math.round(alto * escala);
                    }
                    const canvas = document.createElement('canvas');
                    canvas.width = ancho;
                    canvas.height = alto;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0, ancho, alto);
                    resolve(canvas.toDataURL('image/jpeg', 0.78));
                } catch (_) {
                    resolve(dataUrl);
                }
            };
            img.onerror = () => resolve(dataUrl);
            img.src = dataUrl;
        });
    }

    async function leerArchivoImagenComoDataUrl(archivo) {
        if (!archivo) return '';
        let archivoFinal = archivo;
        const esHeic = archivo.name.toLowerCase().endsWith('.heic') ||
            archivo.name.toLowerCase().endsWith('.heif') ||
            archivo.type === 'image/heic' ||
            archivo.type === 'image/heif';

        if (esHeic) {
            if (typeof heic2any === 'undefined') {
                throw new Error('No se pudo convertir la foto HEIC sin conexión.');
            }
            const resultadoHeic = await heic2any({
                blob: archivo,
                toType: 'image/jpeg',
                quality: 0.85
            });
            const blobFinal = Array.isArray(resultadoHeic) ? resultadoHeic[0] : resultadoHeic;
            archivoFinal = new File(
                [blobFinal],
                archivo.name.replace(/\.[^/.]+$/, '.jpg'),
                { type: 'image/jpeg' }
            );
        }

        return new Promise((resolve, reject) => {
            const lector = new FileReader();
            lector.onload = (e) => resolve(e.target.result || '');
            lector.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
            lector.readAsDataURL(archivoFinal);
        });
    }

    // --- Historial de despachos por día ---

    let filtroHistorial = {
        modo: 'hoy', // 'hoy' | 'ayer' | 'fecha' | 'todos'
        fechaISO: ''
    };

    function obtenerFechaFiltroActual() {
        if (filtroHistorial.modo === 'hoy') return obtenerFechaISODesplazada(0);
        if (filtroHistorial.modo === 'ayer') return obtenerFechaISODesplazada(-1);
        if (filtroHistorial.modo === 'fecha') return filtroHistorial.fechaISO;
        return '';
    }

    function cargarHistorialCompleto() {
        try {
            const crudo = localStorage.getItem(STORAGE_KEYS.HISTORIAL);
            const lista = crudo ? JSON.parse(crudo) : [];
            if (!Array.isArray(lista)) return [];
            return lista.map((item) => ({
                ...item,
                fechaISO: obtenerFechaISOItem(item)
            }));
        } catch (_) {
            return [];
        }
    }

    function guardarHistorial(lista) {
        try {
            localStorage.setItem(STORAGE_KEYS.HISTORIAL, JSON.stringify(lista.slice(0, 500)));
        } catch (_) {}
    }

    function registrarEnHistorial(datos, fechaPersonalizadaISO = '') {
        const lista = cargarHistorialCompleto();
        const ahora = new Date();
        const fechaISO = /^\d{4}-\d{2}-\d{2}$/.test(fechaPersonalizadaISO)
            ? fechaPersonalizadaISO
            : formatearFechaISO(ahora);
        const imagenCaptura = urlImagenActual || '';

        const esDuplicado = (item) => (
            obtenerFechaISOItem(item) === fechaISO &&
            item.telefonoWA === datos.telefonoWA &&
            item.nombre === datos.nombre &&
            item.numeroGuia === datos.numeroGuia
        );

        const duplicadosPrevios = lista.filter(esDuplicado);
        const previoConFoto = duplicadosPrevios.find((item) => item.tieneFoto);
        const tieneFoto = Boolean(imagenCaptura || previoConFoto);

        const entrada = {
            id: Date.now(),
            fecha: formatearFechaLegible(fechaISO) || ahora.toLocaleDateString('es-VE'),
            fechaISO,
            hora: ahora.toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' }),
            empresa: datos.empresa,
            nombre: datos.nombre,
            telefonoWA: datos.telefonoWA,
            numeroGuia: datos.numeroGuia,
            mensaje: datos.mensaje,
            tieneFoto,
            updatedAt: Date.now()
        };

        // Evitar duplicado inmediato si se reenvía al mismo cliente+teléfono el mismo día
        const filtrada = lista.filter((item) => !esDuplicado(item));
        filtrada.unshift(entrada);
        guardarHistorial(filtrada);

        const nube = obtenerNube();
        if (nube && nube.obtenerUsuario()) {
            const idsDuplicados = duplicadosPrevios.map((item) => item.id).filter((id) => id !== entrada.id);
            nube.guardarEnvio(entrada);
            if (idsDuplicados.length > 0) {
                nube.eliminarVariosEnvios(idsDuplicados);
            }
        }

        // Guardar la imagen asociada en IndexedDB (o migrar la foto previa si se reenvió sin cambiarla)
        if (imagenCaptura) {
            const idsAnteriores = duplicadosPrevios.map((item) => item.id).filter((id) => id !== entrada.id);
            comprimirDataUrlParaHistorial(imagenCaptura)
                .then((comprimida) => guardarFotoHistorialDB(entrada.id, comprimida))
                .then(() => eliminarVariasFotosHistorialDB(idsAnteriores));
        } else if (previoConFoto && previoConFoto.id !== entrada.id) {
            const idsAnteriores = duplicadosPrevios.map((item) => item.id).filter((id) => id !== entrada.id);
            obtenerFotoHistorialDB(previoConFoto.id)
                .then((fotoPrevia) => fotoPrevia ? guardarFotoHistorialDB(entrada.id, fotoPrevia) : false)
                .then(() => eliminarVariasFotosHistorialDB(idsAnteriores));
        }

        if (!fechaPersonalizadaISO && filtroHistorial.modo !== 'todos') {
            filtroHistorial = { modo: 'hoy', fechaISO: '' };
        }
        renderizarHistorial();
    }

    function guardarSoloEnHistorial() {
        const nombreRaw = $('nombreCliente').value.trim();
        const guiaRaw = $('numeroGuia').value.trim();
        const telRaw = $('telefonoCliente').value.trim();
        if (!nombreRaw && !guiaRaw && !telRaw) {
            mostrarToast('Escanea una guía o escribe el destinatario antes de guardar.', 'error');
            return;
        }
        const datos = obtenerDatosFormulario();
        const fechaDestino = obtenerFechaFiltroActual() || obtenerFechaISODesplazada(0);
        registrarEnHistorial(datos, fechaDestino);

        const hoyISO = obtenerFechaISODesplazada(0);
        const ayerISO = obtenerFechaISODesplazada(-1);
        if (fechaDestino === hoyISO) {
            mostrarToast('✅ Guía guardada en envíos de hoy.', 'success');
        } else if (fechaDestino === ayerISO) {
            mostrarToast('✅ Guía guardada en envíos de ayer.', 'success');
        } else {
            mostrarToast(`✅ Guía guardada en el ${formatearFechaLegible(fechaDestino)}.`, 'success');
        }
    }

    let idEnvioEditandoFecha = null;

    function abrirModalFecha(id) {
        const item = cargarHistorialCompleto().find((x) => x.id === id);
        if (!item) return;
        idEnvioEditandoFecha = id;
        const sub = $('subtituloModalFecha');
        const input = $('inputFechaModal');
        if (sub) {
            const guiaTxt = item.numeroGuia ? ` · Guía ${item.numeroGuia}` : '';
            sub.textContent = `${item.nombre} (${item.empresa}${guiaTxt})`;
        }
        if (input) {
            input.max = obtenerFechaISODesplazada(0);
            input.value = item.fechaISO || obtenerFechaISODesplazada(0);
        }
        $('modalFechaEnvio').classList.remove('hidden');
    }

    function cerrarModalFecha() {
        idEnvioEditandoFecha = null;
        $('modalFechaEnvio').classList.add('hidden');
    }

    function aplicarFechaRapidaModal(modo) {
        const input = $('inputFechaModal');
        if (!input) return;
        input.value = modo === 'ayer' ? obtenerFechaISODesplazada(-1) : obtenerFechaISODesplazada(0);
    }

    function guardarFechaEnvio() {
        if (idEnvioEditandoFecha === null) return;
        const nuevaFechaISO = $('inputFechaModal').value;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(nuevaFechaISO)) {
            mostrarToast('Elige una fecha válida.', 'error');
            return;
        }
        let actualizado = null;
        const lista = cargarHistorialCompleto().map((item) => {
            if (item.id !== idEnvioEditandoFecha) return item;
            actualizado = {
                ...item,
                fechaISO: nuevaFechaISO,
                fecha: formatearFechaLegible(nuevaFechaISO),
                updatedAt: Date.now()
            };
            return actualizado;
        });
        guardarHistorial(lista);
        if (actualizado) {
            const nube = obtenerNube();
            if (nube && nube.obtenerUsuario()) {
                nube.guardarEnvio(actualizado);
            }
        }
        cerrarModalFecha();
        renderizarHistorial();
        mostrarToast(`📅 Fecha cambiada al ${formatearFechaLegible(nuevaFechaISO)}.`, 'success');
    }

    function eliminarDeHistorial(id) {
        const lista = cargarHistorialCompleto().filter((item) => item.id !== id);
        guardarHistorial(lista);
        eliminarFotoHistorialDB(id);
        const nube = obtenerNube();
        if (nube && nube.obtenerUsuario()) {
            nube.eliminarEnvio(id);
        }
        renderizarHistorial();
    }

    function seleccionarFiltroHistorial(modo, fechaPersonalizada = '') {
        if (modo === 'hoy' || modo === 'ayer' || modo === 'todos') {
            filtroHistorial = { modo, fechaISO: '' };
        } else if (modo === 'fecha') {
            const hoyISO = obtenerFechaISODesplazada(0);
            const ayerISO = obtenerFechaISODesplazada(-1);
            if (!fechaPersonalizada) {
                filtroHistorial = { modo: 'todos', fechaISO: '' };
            } else if (fechaPersonalizada === hoyISO) {
                filtroHistorial = { modo: 'hoy', fechaISO: '' };
            } else if (fechaPersonalizada === ayerISO) {
                filtroHistorial = { modo: 'ayer', fechaISO: '' };
            } else {
                filtroHistorial = { modo: 'fecha', fechaISO: fechaPersonalizada };
            }
        }
        renderizarHistorial();
    }

    function limpiarHistorial() {
        const fechaObjetivo = obtenerFechaFiltroActual();
        const nube = obtenerNube();
        if (!fechaObjetivo) {
            if (!window.confirm('¿Seguro que deseas borrar todo el historial de todos los días?')) {
                return;
            }
            localStorage.removeItem(STORAGE_KEYS.HISTORIAL);
            limpiarTodasFotosHistorialDB();
            if (nube && nube.obtenerUsuario()) {
                nube.limpiarTodosEnvios();
            }
            renderizarHistorial();
            mostrarToast('Historial completo limpiado.');
            return;
        }

        const etiquetaDia = filtroHistorial.modo === 'hoy'
            ? 'hoy'
            : (filtroHistorial.modo === 'ayer' ? 'ayer' : `el ${formatearFechaLegible(fechaObjetivo)}`);
        if (!window.confirm(`¿Seguro que deseas borrar todos los envíos de ${etiquetaDia}?`)) {
            return;
        }

        const todos = cargarHistorialCompleto();
        const idsEliminados = todos
            .filter((item) => obtenerFechaISOItem(item) === fechaObjetivo)
            .map((item) => item.id);
        const restantes = todos.filter(
            (item) => obtenerFechaISOItem(item) !== fechaObjetivo
        );
        guardarHistorial(restantes);
        eliminarVariasFotosHistorialDB(idsEliminados);
        if (nube && nube.obtenerUsuario() && idsEliminados.length > 0) {
            nube.eliminarVariosEnvios(idsEliminados);
        }
        renderizarHistorial();

        if (filtroHistorial.modo === 'hoy') {
            mostrarToast('Envíos de hoy limpiados.');
        } else if (filtroHistorial.modo === 'ayer') {
            mostrarToast('Envíos de ayer limpiados.');
        } else {
            mostrarToast(`Envíos del ${formatearFechaLegible(fechaObjetivo)} limpiados.`);
        }
    }

    async function exportarHistorial() {
        const lista = cargarHistorialCompleto();
        if (lista.length === 0) {
            mostrarToast('No hay envíos en el historial para exportar.', 'error');
            return;
        }
        const hoyISO = obtenerFechaISODesplazada(0);
        const todasLasFotos = await obtenerTodasFotosHistorialDB();
        const fotosExportadas = {};
        lista.forEach((item) => {
            const clave = String(item.id);
            if (todasLasFotos[clave]) {
                fotosExportadas[clave] = todasLasFotos[clave];
            }
        });
        const payload = {
            app: 'myriedesign-guias',
            version: 2,
            exportadoEn: new Date().toISOString(),
            total: lista.length,
            historial: lista,
            fotos: fotosExportadas
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const enlace = document.createElement('a');
        enlace.href = url;
        enlace.download = `myriedesign-historial-${hoyISO}.json`;
        document.body.appendChild(enlace);
        enlace.click();
        enlace.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        const totalFotos = Object.keys(fotosExportadas).length;
        const detalleFotos = totalFotos > 0 ? ` y ${totalFotos} fotos` : '';
        mostrarToast(`✅ Respaldo exportado (${lista.length} envíos${detalleFotos}).`, 'success');
    }

    function abrirSelectorImportarHistorial() {
        const input = $('inputImportarHistorial');
        if (input) input.click();
    }

    async function importarHistorialArchivo(event) {
        const input = event && event.target;
        const archivo = input && input.files && input.files[0];
        if (!archivo) return;

        try {
            const texto = await archivo.text();
            const parsed = JSON.parse(texto);
            const registros = Array.isArray(parsed)
                ? parsed
                : (parsed && Array.isArray(parsed.historial) ? parsed.historial : null);
            const fotosImportadas = (parsed && parsed.fotos && typeof parsed.fotos === 'object')
                ? parsed.fotos
                : {};

            if (!registros) {
                mostrarToast('El archivo no tiene un formato de respaldo válido.', 'error');
                return;
            }

            const registrosConEstadoFoto = registros.map((reg) => {
                if (!reg || typeof reg !== 'object') return reg;
                const clave = reg.id !== undefined ? String(reg.id) : '';
                return {
                    ...reg,
                    tieneFoto: Boolean(clave && fotosImportadas[clave])
                };
            });

            const actual = cargarHistorialCompleto();
            const { lista, agregados } = combinarHistoriales(actual, registrosConEstadoFoto);

            // Restaurar fotos importadas en IndexedDB para los registros que las traigan
            const idsPresentes = new Set(lista.map((item) => String(item.id)));
            const promesasFotos = [];
            Object.keys(fotosImportadas).forEach((clave) => {
                if (idsPresentes.has(clave) && typeof fotosImportadas[clave] === 'string' && fotosImportadas[clave].startsWith('data:image/')) {
                    promesasFotos.push(guardarFotoHistorialDB(Number(clave), fotosImportadas[clave]));
                }
            });
            if (promesasFotos.length > 0) {
                await Promise.all(promesasFotos);
            }

            guardarHistorial(lista);
            const nube = obtenerNube();
            if (nube && nube.obtenerUsuario()) {
                nube.guardarVariosEnvios(lista);
            }
            filtroHistorial = { modo: 'todos', fechaISO: '' };
            renderizarHistorial();

            if (agregados > 0) {
                mostrarToast(`✅ Respaldo importado: ${agregados} envíos nuevos (${lista.length} en total).`, 'success');
            } else {
                mostrarToast('ℹ️ Los envíos del respaldo ya estaban en tu historial.');
            }
        } catch (_) {
            mostrarToast('No se pudo leer el archivo. Asegúrate de elegir un respaldo .json.', 'error');
        } finally {
            if (input) input.value = '';
        }
    }

    function actualizarControlesFiltroHistorial(fechaObjetivo) {
        const titulo = $('tituloHistorial');
        const btnLimpiar = $('btnLimpiarHistorial');
        const inputFecha = $('filtroFechaHistorial');

        if (titulo) {
            if (filtroHistorial.modo === 'hoy') {
                titulo.textContent = 'Envíos de hoy';
            } else if (filtroHistorial.modo === 'ayer') {
                titulo.textContent = 'Envíos de ayer';
            } else if (filtroHistorial.modo === 'fecha' && fechaObjetivo) {
                titulo.textContent = `Envíos del ${formatearFechaLegible(fechaObjetivo)}`;
            } else {
                titulo.textContent = 'Todos los envíos';
            }
        }

        if (btnLimpiar) {
            btnLimpiar.textContent = fechaObjetivo ? 'Limpiar día' : 'Limpiar todo';
        }

        if (inputFecha) {
            inputFecha.max = obtenerFechaISODesplazada(0);
            inputFecha.value = fechaObjetivo || '';
        }

        document.querySelectorAll('.history-pill[data-filtro]').forEach((btn) => {
            const esActivo = btn.getAttribute('data-filtro') === filtroHistorial.modo;
            btn.classList.toggle('active', esActivo);
            btn.setAttribute('aria-pressed', esActivo ? 'true' : 'false');
        });
    }

    function renderizarHistorial() {
        const fechaObjetivo = obtenerFechaFiltroActual();
        const todos = cargarHistorialCompleto();
        const lista = filtrarHistorialPorFecha(todos, fechaObjetivo);
        const ul = $('listaHistorial');
        const badge = $('contadorHistorial');
        const badgeTab = $('badgeTabEnvios');
        const btnLimpiar = $('btnLimpiarHistorial');

        actualizarControlesFiltroHistorial(fechaObjetivo);

        badge.textContent = String(lista.length);
        if (badgeTab) badgeTab.textContent = String(todos.length);
        btnLimpiar.classList.toggle('hidden', lista.length === 0);
        ul.innerHTML = '';

        if (lista.length === 0) {
            let mensajeVacio = 'Aún no hay envíos en el historial.';
            if (filtroHistorial.modo === 'hoy') {
                mensajeVacio = 'Aún no has enviado notificaciones hoy.';
            } else if (filtroHistorial.modo === 'ayer') {
                mensajeVacio = 'No hay envíos registrados para ayer.';
            } else if (filtroHistorial.modo === 'fecha' && fechaObjetivo) {
                mensajeVacio = `No hay envíos registrados para el ${formatearFechaLegible(fechaObjetivo)}.`;
            }
            const emptyLi = document.createElement('li');
            emptyLi.className = 'empty-state';
            emptyLi.textContent = mensajeVacio;
            ul.appendChild(emptyLi);
            return;
        }

        const mostrarFechaEnItem = !fechaObjetivo;

        lista.forEach((item) => {
            const li = document.createElement('li');
            li.className = 'history-item';

            const info = document.createElement('div');
            info.className = 'history-info';

            const nombreEl = document.createElement('div');
            nombreEl.className = 'history-name';
            nombreEl.textContent = item.nombre;

            const metaEl = document.createElement('div');
            metaEl.className = 'history-meta';
            const fechaItemTxt = mostrarFechaEnItem && item.fechaISO
                ? ` · ${formatearFechaLegible(item.fechaISO)}`
                : '';
            const guiaTxt = item.numeroGuia ? ` · Guía ${item.numeroGuia}` : '';
            metaEl.textContent = `${item.empresa}${fechaItemTxt} · ${item.hora}${guiaTxt}`;

            info.appendChild(nombreEl);
            info.appendChild(metaEl);

            const acciones = document.createElement('div');
            acciones.className = 'history-actions';

            if (item.telefonoWA) {
                const btnReenviar = document.createElement('button');
                btnReenviar.type = 'button';
                btnReenviar.className = 'btn-mini';
                btnReenviar.title = 'Abrir WhatsApp de nuevo';
                btnReenviar.setAttribute('aria-label', 'Abrir WhatsApp de nuevo');
                btnReenviar.textContent = '💬';
                btnReenviar.onclick = () => {
                    window.open(`https://wa.me/${item.telefonoWA}?text=${encodeURIComponent(item.mensaje)}`, '_blank');
                };
                acciones.appendChild(btnReenviar);
            }

            const btnFoto = document.createElement('button');
            btnFoto.type = 'button';
            if (item.tieneFoto) {
                btnFoto.className = 'btn-mini btn-mini-photo';
                btnFoto.title = 'Ver imagen de la guía';
                btnFoto.setAttribute('aria-label', 'Ver imagen de la guía');
                btnFoto.textContent = '🖼️';
                btnFoto.onclick = () => verFotoDeHistorial(item.id);
            } else {
                btnFoto.className = 'btn-mini btn-mini-photo-empty';
                btnFoto.title = 'Anexar imagen de la guía';
                btnFoto.setAttribute('aria-label', 'Anexar imagen de la guía');
                btnFoto.textContent = '📷';
                btnFoto.onclick = () => abrirSelectorFotoHistorial(item.id);
            }
            acciones.appendChild(btnFoto);

            const btnFecha = document.createElement('button');
            btnFecha.type = 'button';
            btnFecha.className = 'btn-mini';
            btnFecha.title = 'Cambiar fecha del envío';
            btnFecha.setAttribute('aria-label', 'Cambiar fecha del envío');
            btnFecha.textContent = '📅';
            btnFecha.onclick = () => abrirModalFecha(item.id);

            const btnBorrar = document.createElement('button');
            btnBorrar.type = 'button';
            btnBorrar.className = 'btn-mini';
            btnBorrar.title = 'Quitar del historial';
            btnBorrar.setAttribute('aria-label', 'Quitar del historial');
            btnBorrar.textContent = '🗑️';
            btnBorrar.onclick = () => eliminarDeHistorial(item.id);

            acciones.appendChild(btnFecha);
            acciones.appendChild(btnBorrar);

            li.appendChild(info);
            li.appendChild(acciones);
            ul.appendChild(li);
        });
    }

    // --- Ajustes (teléfono propio + plantilla) ---

    function cargarAjustes() {
        $('telefonoPropio').value = obtenerTelefonoPropio();
        $('plantillaMensaje').value = obtenerPlantillaGuardada();
    }

    function guardarAjustes() {
        const propio = normalizarTelefonoLocal($('telefonoPropio').value);
        $('telefonoPropio').value = propio;
        localStorage.setItem(STORAGE_KEYS.TELEFONO_PROPIO, propio);

        const plantilla = $('plantillaMensaje').value.trim() || PLANTILLA_DEFAULT;
        localStorage.setItem(STORAGE_KEYS.PLANTILLA, plantilla);

        const nube = obtenerNube();
        if (nube && nube.obtenerUsuario()) {
            nube.guardarAjustes({ telefonoPropio: propio, plantilla });
        }

        mensajeEditadoManualmente = false;
        actualizarVistaPreviaMensaje(true);
        mostrarToast('✅ Ajustes guardados.', 'success');
    }

    function restaurarPlantilla() {
        $('plantillaMensaje').value = PLANTILLA_DEFAULT;
        localStorage.removeItem(STORAGE_KEYS.PLANTILLA);
        const nube = obtenerNube();
        if (nube && nube.obtenerUsuario()) {
            nube.guardarAjustes({ telefonoPropio: obtenerTelefonoPropio(), plantilla: PLANTILLA_DEFAULT });
        }
        mensajeEditadoManualmente = false;
        actualizarVistaPreviaMensaje(true);
        mostrarToast('Plantilla original restaurada.');
    }

    // --- Modal imagen y fotos anexas del historial ---

    let idEnvioViendoFoto = null;
    let idEnvioAdjuntandoFoto = null;

    function verImagenCompleta() {
        if (!urlImagenActual) return;
        idEnvioViendoFoto = null;
        $('imagenModal').src = urlImagenActual;
        const barraAcciones = $('modalImagenAcciones');
        if (barraAcciones) barraAcciones.classList.add('hidden');
        $('modalImagen').classList.remove('hidden');
    }

    async function verFotoDeHistorial(id) {
        const fotoDataUrl = await obtenerFotoHistorialDB(id);
        if (!fotoDataUrl) {
            mostrarToast('Esta guía no tiene imagen guardada. Elige una foto para anexarla.');
            abrirSelectorFotoHistorial(id);
            return;
        }
        idEnvioViendoFoto = id;
        $('imagenModal').src = fotoDataUrl;
        const barraAcciones = $('modalImagenAcciones');
        if (barraAcciones) barraAcciones.classList.remove('hidden');
        $('modalImagen').classList.remove('hidden');
    }

    function abrirSelectorFotoHistorial(id) {
        idEnvioAdjuntandoFoto = id;
        const input = $('inputFotoHistorial');
        if (input) {
            input.value = '';
            input.click();
        }
    }

    function cambiarFotoHistorialActual() {
        if (idEnvioViendoFoto === null) return;
        abrirSelectorFotoHistorial(idEnvioViendoFoto);
    }

    async function procesarFotoParaHistorial(event) {
        const input = event && event.target;
        const archivo = input && input.files && input.files[0];
        const idDestino = idEnvioAdjuntandoFoto;
        if (!archivo || idDestino === null) {
            if (input) input.value = '';
            return;
        }

        try {
            const dataUrlCruda = await leerArchivoImagenComoDataUrl(archivo);
            const dataUrlComprimida = await comprimirDataUrlParaHistorial(dataUrlCruda);
            const guardada = await guardarFotoHistorialDB(idDestino, dataUrlComprimida);
            if (!guardada) {
                mostrarToast('No se pudo guardar la imagen en este navegador.', 'error');
                return;
            }

            let envioActualizado = null;
            const lista = cargarHistorialCompleto().map((item) => {
                if (item.id !== idDestino) return item;
                envioActualizado = { ...item, tieneFoto: true, updatedAt: Date.now() };
                return envioActualizado;
            });
            guardarHistorial(lista);
            if (envioActualizado) {
                const nube = obtenerNube();
                if (nube && nube.obtenerUsuario()) {
                    nube.guardarEnvio(envioActualizado);
                }
            }
            renderizarHistorial();

            if (idEnvioViendoFoto === idDestino && !$('modalImagen').classList.contains('hidden')) {
                $('imagenModal').src = dataUrlComprimida;
            }
            mostrarToast('✅ Imagen de la guía anexada al historial.', 'success');
        } catch (err) {
            console.error('Error anexando imagen al historial:', err);
            mostrarToast(err && err.message ? err.message : 'No se pudo procesar la imagen.', 'error');
        } finally {
            idEnvioAdjuntandoFoto = null;
            if (input) input.value = '';
        }
    }

    async function compartirFotoHistorialActual() {
        if (idEnvioViendoFoto === null) return;
        const item = cargarHistorialCompleto().find((x) => x.id === idEnvioViendoFoto);
        const fotoDataUrl = await obtenerFotoHistorialDB(idEnvioViendoFoto);
        if (!item || !fotoDataUrl) {
            mostrarToast('No se encontró la imagen de esta guía.', 'error');
            return;
        }

        const foto = await generarJpegCompartible(fotoDataUrl);
        if (!foto) {
            mostrarToast('No se pudo preparar la imagen para compartir.', 'error');
            return;
        }

        const mensaje = item.mensaje || construirMensajeWhatsApp({
            nombre: item.nombre,
            empresa: item.empresa,
            numeroGuia: item.numeroGuia,
            plantilla: obtenerPlantillaGuardada()
        });

        if (navigator.share) {
            const puedeSoloFoto = typeof navigator.canShare === 'function'
                ? navigator.canShare({ files: [foto] })
                : true;

            if (puedeSoloFoto) {
                const esIOS = esDispositivoIOS();
                const shareConTexto = { files: [foto], text: mensaje };
                const puedeFotoYTexto = !esIOS && (
                    typeof navigator.canShare !== 'function' ||
                    navigator.canShare(shareConTexto)
                );

                if (puedeFotoYTexto) {
                    try {
                        await navigator.share(shareConTexto);
                        mostrarToast('✅ Foto y mensaje compartidos.', 'success');
                        return;
                    } catch (err) {
                        if (err && err.name === 'AbortError') return;
                    }
                }

                copiarTextoEnSegundoPlano(mensaje);
                try {
                    await navigator.share({ files: [foto] });
                    mostrarToast('✅ Foto compartida. Mensaje copiado para pegar.', 'success');
                    return;
                } catch (err) {
                    if (err && err.name === 'AbortError') return;
                }
            }
        }

        descargarFotoLocal(foto, item);
        copiarTextoEnSegundoPlano(mensaje);
        mostrarToast('📥 Foto descargada y mensaje copiado.');
    }

    function cerrarImagenCompleta() {
        idEnvioViendoFoto = null;
        $('modalImagen').classList.add('hidden');
        const barraAcciones = $('modalImagenAcciones');
        if (barraAcciones) barraAcciones.classList.add('hidden');
    }

    // --- Tema claro / oscuro ---

    function aplicarTema(esOscuro, guardar = false) {
        if (esOscuro) {
            document.documentElement.setAttribute('data-theme', 'dark');
        } else {
            document.documentElement.removeAttribute('data-theme');
        }

        const btnTema = $('btnToggleTema');
        if (btnTema) {
            btnTema.textContent = esOscuro ? '☀️' : '🌙';
            btnTema.title = esOscuro ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';
        }

        const metaTheme = $('metaThemeColor');
        if (metaTheme) {
            metaTheme.setAttribute('content', esOscuro ? '#0b1120' : '#2563eb');
        }

        if (guardar) {
            try {
                localStorage.setItem(STORAGE_KEYS.TEMA, esOscuro ? 'dark' : 'light');
            } catch (_) {}
        }
    }

    function iniciarTema() {
        let guardado = null;
        try {
            guardado = localStorage.getItem(STORAGE_KEYS.TEMA);
        } catch (_) {}

        const mediaOscuro = window.matchMedia('(prefers-color-scheme: dark)');
        const esOscuroInicial = guardado ? guardado === 'dark' : mediaOscuro.matches;
        aplicarTema(esOscuroInicial, false);

        const btnTema = $('btnToggleTema');
        if (btnTema) {
            btnTema.addEventListener('click', () => {
                const actualmenteOscuro = document.documentElement.getAttribute('data-theme') === 'dark';
                aplicarTema(!actualmenteOscuro, true);
            });
        }

        if (mediaOscuro.addEventListener) {
            mediaOscuro.addEventListener('change', (e) => {
                if (!localStorage.getItem(STORAGE_KEYS.TEMA)) {
                    aplicarTema(e.matches, false);
                }
            });
        }
    }

    // --- Sincronización en la nube (Firebase) ---

    let integracionNubeActiva = false;
    let pendienteFusionInicialNube = false;

    function actualizarUINube(user, estado = '', detalle = '') {
        const punto = $('puntoNube');
        const titulo = $('estadoNubeTitulo');
        const sub = $('estadoNubeDetalle');
        const btnConectar = $('btnIniciarSesionNube');
        const btnSalir = $('btnCerrarSesionNube');
        if (!punto || !titulo || !sub) return;

        punto.className = 'cloud-dot';

        if (!user) {
            punto.classList.add('cloud-dot-off');
            titulo.textContent = 'Respaldo en la nube desactivado';
            sub.textContent = 'Conecta tu cuenta Google para no perder guías';
            if (btnConectar) btnConectar.classList.remove('hidden');
            if (btnSalir) btnSalir.classList.add('hidden');
            return;
        }

        if (btnConectar) btnConectar.classList.add('hidden');
        if (btnSalir) btnSalir.classList.remove('hidden');

        const correo = user.email || user.displayName || 'Cuenta Google';
        titulo.textContent = `☁️ ${correo}`;

        if (estado === 'syncing') {
            punto.classList.add('cloud-dot-syncing');
            sub.textContent = 'Sincronizando guías...';
        } else if (estado === 'offline') {
            punto.classList.add('cloud-dot-syncing');
            sub.textContent = 'Sin conexión · se subirá al reconectar';
        } else if (estado === 'error') {
            punto.classList.add('cloud-dot-error');
            sub.textContent = detalle ? `Error de sincronización (${detalle})` : 'Error de sincronización';
        } else {
            punto.classList.add('cloud-dot-ok');
            sub.textContent = 'Sincronizado automáticamente en la nube';
        }
    }

    async function iniciarSesionNube() {
        const nube = obtenerNube();
        if (!nube) {
            mostrarToast('El módulo de nube aún está cargando. Intenta de nuevo en un segundo.', 'error');
            return;
        }
        const res = await nube.iniciarSesionGoogle();
        if (res && res.ok) {
            if (!res.redirect) {
                mostrarToast('✅ Conectado a la nube. Tus guías ya se respaldan automáticamente.', 'success');
            }
            return;
        }
        if (res && res.cancelled) return;
        if (res && res.code === 'auth/unauthorized-domain') {
            mostrarToast('Dominio no autorizado en Firebase Auth. Agrégalo en la consola.', 'error');
            return;
        }
        mostrarToast('No se pudo iniciar sesión con Google. Intenta de nuevo.', 'error');
    }

    async function cerrarSesionNube() {
        const nube = obtenerNube();
        if (!nube) return;
        if (!window.confirm('¿Desconectar respaldo en la nube en este dispositivo? Tus guías seguirán guardadas en tu cuenta Google.')) {
            return;
        }
        await nube.cerrarSesion();
        mostrarToast('Sesión en la nube cerrada.');
    }

    async function sincronizarAjustesConNube(nube) {
        const remotos = await nube.obtenerAjustes();
        if (remotos && typeof remotos === 'object') {
            if (typeof remotos.telefonoPropio === 'string' && remotos.telefonoPropio) {
                localStorage.setItem(STORAGE_KEYS.TELEFONO_PROPIO, remotos.telefonoPropio);
            }
            if (typeof remotos.plantilla === 'string' && remotos.plantilla.trim()) {
                localStorage.setItem(STORAGE_KEYS.PLANTILLA, remotos.plantilla);
            }
            cargarAjustes();
            actualizarVistaPreviaMensaje(true);
        } else {
            const propio = obtenerTelefonoPropio();
            const plantilla = obtenerPlantillaGuardada();
            if (propio || plantilla !== PLANTILLA_DEFAULT) {
                nube.guardarAjustes({ telefonoPropio: propio, plantilla });
            }
        }
    }

    async function subirLocalesFaltantesANube(nube, listaLocal, listaNube) {
        if (!Array.isArray(listaLocal) || listaLocal.length === 0) return;
        const idsNube = new Set(listaNube.map((it) => String(it.id)));
        const faltantes = listaLocal.filter((it) => !idsNube.has(String(it.id)));
        if (faltantes.length === 0) return;
        await nube.guardarVariosEnvios(faltantes);
        for (const item of faltantes) {
            if (item.tieneFoto) {
                const fotoLocal = await obtenerFotoHistorialDB(item.id);
                if (fotoLocal) {
                    await nube.guardarFoto(item.id, fotoLocal);
                }
            }
        }
    }

    function iniciarIntegracionNube() {
        if (integracionNubeActiva) return;
        const nube = obtenerNube();
        if (!nube) {
            window.addEventListener('nube-myriedesign-lista', iniciarIntegracionNube, { once: true });
            return;
        }
        integracionNubeActiva = true;

        nube.alCambiarUsuario((user) => {
            actualizarUINube(user, nube.obtenerEstado());
            if (user) {
                pendienteFusionInicialNube = true;
                sincronizarAjustesConNube(nube);
            } else {
                pendienteFusionInicialNube = false;
            }
        });

        nube.alCambiarEstado((estado, detalle) => {
            actualizarUINube(nube.obtenerUsuario(), estado, detalle);
        });

        nube.alRecibirEnvios((listaNube, meta = {}) => {
            if (!nube.obtenerUsuario()) return;
            if (pendienteFusionInicialNube) {
                if (meta && meta.fromCache && navigator.onLine && listaNube.length === 0) {
                    return;
                }
                pendienteFusionInicialNube = false;
                const local = cargarHistorialCompleto();
                const { lista } = combinarHistoriales(listaNube, local);
                guardarHistorial(lista);
                renderizarHistorial();
                subirLocalesFaltantesANube(nube, local, listaNube);
                return;
            }
            const normalizada = listaNube
                .map((it, i) => normalizarItemHistorial(it, i))
                .filter(Boolean)
                .sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));
            guardarHistorial(normalizada);
            renderizarHistorial();
        });
    }

    // --- Inicialización PWA y eventos ---

    function iniciarApp() {
        iniciarTema();
        cargarAjustes();
        actualizarVistaPreviaMensaje(true);
        renderizarHistorial();
        iniciarIntegracionNube();

        ['empresa', 'nombreCliente', 'numeroGuia'].forEach((id) => {
            $(id).addEventListener('input', () => actualizarVistaPreviaMensaje());
            $(id).addEventListener('change', () => {
                if (id === 'empresa') $('avisoEmpresa').classList.add('hidden');
                actualizarVistaPreviaMensaje();
            });
        });

        $('mensajePreview').addEventListener('input', () => {
            mensajeEditadoManualmente = true;
        });

        $('btnRestablecerMensaje').addEventListener('click', () => {
            mensajeEditadoManualmente = false;
            actualizarVistaPreviaMensaje(true);
        });

        $('btnToggleAjustes').addEventListener('click', () => {
            const panel = $('panelAjustes');
            panel.classList.toggle('hidden');
        });

        const inputFechaHistorial = $('filtroFechaHistorial');
        if (inputFechaHistorial) {
            inputFechaHistorial.addEventListener('change', (e) => {
                seleccionarFiltroHistorial('fecha', e.target.value);
            });
        }

        if ('serviceWorker' in navigator) {
            window.addEventListener('load', () => navigator.serviceWorker.register('sw.js'));
        }

        const btnInstalar = $('btnInstalar');
        const ayudaInstalar = $('ayudaInstalar');
        const yaInstalada = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;

        window.addEventListener('beforeinstallprompt', (e) => {
            e.preventDefault();
            avisoInstalar = e;
            btnInstalar.hidden = false;
        });

        btnInstalar.addEventListener('click', async () => {
            if (!avisoInstalar) return;
            avisoInstalar.prompt();
            await avisoInstalar.userChoice;
            avisoInstalar = null;
            btnInstalar.hidden = true;
        });

        window.addEventListener('appinstalled', () => {
            btnInstalar.hidden = true;
            ayudaInstalar.hidden = false;
            ayudaInstalar.textContent = '✅ App instalada. Búscala en tu lista de aplicaciones.';
        });

        const esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
        if (esIOS && !yaInstalada) {
            ayudaInstalar.hidden = false;
            ayudaInstalar.textContent = 'Para instalar en iPhone: toca Compartir (cuadro con flecha arriba) → "Agregar a pantalla de inicio".';
        }
    }

    // Exponer handlers usados desde el HTML
    root.procesarGuiaInteligente = procesarGuiaInteligente;
    root.seleccionarSugerencia = seleccionarSugerencia;
    root.seleccionarTelefono = seleccionarTelefono;
    root.dictarVoz = dictarVoz;
    root.verImagenCompleta = verImagenCompleta;
    root.cerrarImagenCompleta = cerrarImagenCompleta;
    root.verFotoDeHistorial = verFotoDeHistorial;
    root.abrirSelectorFotoHistorial = abrirSelectorFotoHistorial;
    root.procesarFotoParaHistorial = procesarFotoParaHistorial;
    root.compartirFotoHistorialActual = compartirFotoHistorialActual;
    root.cambiarFotoHistorialActual = cambiarFotoHistorialActual;
    root.enviarWhatsApp = enviarWhatsApp;
    root.compartirFotoYMensaje = compartirFotoYMensaje;
    root.copiarMensaje = copiarMensaje;
    root.guardarSoloEnHistorial = guardarSoloEnHistorial;
    root.nuevaGuia = nuevaGuia;
    root.guardarAjustes = guardarAjustes;
    root.restaurarPlantilla = restaurarPlantilla;
    root.cambiarPestana = cambiarPestana;
    root.seleccionarFiltroHistorial = seleccionarFiltroHistorial;
    root.abrirModalFecha = abrirModalFecha;
    root.cerrarModalFecha = cerrarModalFecha;
    root.aplicarFechaRapidaModal = aplicarFechaRapidaModal;
    root.guardarFechaEnvio = guardarFechaEnvio;
    root.limpiarHistorial = limpiarHistorial;
    root.exportarHistorial = exportarHistorial;
    root.abrirSelectorImportarHistorial = abrirSelectorImportarHistorial;
    root.importarHistorialArchivo = importarHistorialArchivo;
    root.iniciarSesionNube = iniciarSesionNube;
    root.cerrarSesionNube = cerrarSesionNube;

    document.addEventListener('DOMContentLoaded', iniciarApp);
})(typeof window !== 'undefined' ? window : globalThis);
