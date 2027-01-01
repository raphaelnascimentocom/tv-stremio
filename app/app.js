// App de TV para Samsung 2018 (Chromium 56): só ES5. A própria TV junta o torrent; o servidor do Stremio no Mac é a reserva.
(function () {
    'use strict';

    var ESQ = 37, CIMA = 38, DIR = 39, BAIXO = 40, OK = 13;
    var VOLTAR = [27, 8, 10009, 461];
    var META = 'https://v3-cinemeta.strem.io', LEGENDAS = 'https://opensubtitles-v3.strem.io';
    // Sintel é filme livre da Blender Foundation: toca sem conta e sem o Mac.
    var LIVRE = { url: 'https://archive.org/download/Sintel/sintel-2048-stereo_512kb.mp4', res: '480p', gb: 0.1, nota: 999 }, LIVRE_ID = 'tt1727587';

    // ---- Utilidades ----
    function $(s, raiz) { return (raiz || document).querySelector(s); }
    function el(tag, classe, texto) {
        var n = document.createElement(tag);
        if (classe) n.className = classe;
        if (texto !== undefined) n.textContent = texto;
        return n;
    }
    function por(pai) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) pai.appendChild(arguments[i]); return pai; }
    // Ícones em linha, na cor do texto. São desenho puro: não baixam nada.
    var ICONES = { lupa: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.4 15.4L20.5 20.5"/>', toca: '<path d="M8 5.2v13.6L19 12z" fill="currentColor"/>', pausa: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
        balao: '<rect x="2.8" y="4.8" width="18.4" height="14.4" rx="3.6"/><path d="M7.2 14.6h5M16 14.6h.8"/>',
        links: '<path d="M10.2 13.6a4.1 4.1 0 0 0 6.2.4l2.7-2.7a4.1 4.1 0 0 0-5.8-5.8l-1.5 1.5"/><path d="M13.8 10.4a4.1 4.1 0 0 0-6.2-.4l-2.7 2.7a4.1 4.1 0 0 0 5.8 5.8l1.5-1.5"/>',
        velocidade: '<path d="M5 18.4a9.2 9.2 0 1 1 14 0"/><path d="M12 13.4l3.9-4.6"/>',
        comeco: '<path d="M3.6 4.6v5.2h5.2"/><path d="M4.2 9.6a8.5 8.5 0 1 1-.6 4.6"/>' };
    function icone(n) { var s = el('span', 'icone ' + n); s.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONES[n] + '</svg>'; return s; }
    function botaoIcone(n, nome) { var b = el('div', 'botao redondo'); por(b, icone(n)); b.setAttribute('aria-label', nome); return b; }
    var DONO = 'Rapha';
    function saudacao() { var h = new Date().getHours(); return (h < 5 ? 'Boa madrugada' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite') + ', ' + DONO; }
    function limita(v, a, b) { return v < a ? a : v > b ? b : v; }
    function dois(n) { return (n < 10 ? '0' : '') + n; }
    function relogio(ms) { var s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + dois(m) : m) + ':' + dois(s % 60); }
    function duracao(min) { min = Math.max(1, Math.round(min)); var h = Math.floor(min / 60), m = min % 60; return h ? h + 'h' + (m ? dois(m) : '') : m + ' min'; }
    function hora(d) { return dois(d.getHours()) + ':' + dois(d.getMinutes()); }
    function guarda(k, v) { try { localStorage.setItem('tvapp.' + k, JSON.stringify(v)); } catch (e) {} }
    function le(k, padrao) { try { var v = JSON.parse(localStorage.getItem('tvapp.' + k)); return v === null ? padrao : v; } catch (e) { return padrao; } }
    function pede(url, cb, ms) {
        var x = new XMLHttpRequest(), fim = false;
        function volta(erro, r) { if (!fim) { fim = true; cb(erro, r); } }
        x.open('GET', url, true); x.timeout = ms || 25000;
        x.onload = function () { if (x.status === 200) volta(null, x.responseText); else volta('http ' + x.status); };
        x.onerror = function () { volta('rede'); }; x.ontimeout = function () { volta('demora'); };
        x.send();
        return function () { fim = true; x.abort(); };
    }
    function pedeJson(url, cb, ms) { return pede(url, function (e, t) { var j = null; if (!e) try { j = JSON.parse(t); } catch (x) { e = 'json'; } cb(e, j); }, ms); }
    function arte(tipo, id) { return 'https://images.metahub.space/' + tipo + '/' + id + '/img'; }
    // A rede de casa engasga: imagem que falha tenta de novo, cada vez mais espaçada, enquanto ainda está na tela.
    function insiste(img, url, vezes, desiste) {
        var n = 0;
        img.onerror = function () { if (++n > vezes) { if (desiste) desiste(); return; } setTimeout(function () { if (img.quer === url && document.documentElement.contains(img)) img.src = url + (url.indexOf('?') < 0 ? '?' : '&') + 'r=' + n; }, 700 * n); };
        img.quer = url; img.src = url;
    }

    // ---- Conta do Stremio ----
    // A conta só é lida: o que se assiste aqui fica guardado na TV, e nada muda na biblioteca do Stremio.
    var API = 'https://api.strem.io/api/', CODIGO = 'https://link.stremio.com/api/';
    var conta = le('conta', null), progresso = le('progresso', {}), naLista = le('naLista', {}), andamento = [], minhaLista = [];
    var EXEMPLO = [{ id: 'tt1727587', parte: 0.12, quando: 4 }, { id: 'tt15239678', parte: 0.43, quando: 3 }, { id: 'tt5875444', parte: 0.68, t: 1, e: 3, quando: 2 }, { id: 'tt0314331', parte: 0.3, quando: 1 }];
    var EXEMPLO_LISTA = ['tt33764258', 'tt9813792', 'tt0457939'];
    function api(metodo, corpo, cb) {
        var x = new XMLHttpRequest(), fim = false;
        function volta(erro, r) { if (!fim) { fim = true; cb(erro, r); } }
        x.open('POST', API + metodo, true); x.timeout = 25000; x.setRequestHeader('Content-Type', 'application/json');
        x.onload = function () { var j = null; try { j = JSON.parse(x.responseText); } catch (e) {} if (j && j.result) volta(null, j.result); else volta(j && j.error && j.error.code === 1 ? 'sessao' : 'resposta'); };
        x.onerror = function () { volta('rede'); }; x.ontimeout = function () { volta('demora'); };
        x.send(JSON.stringify(corpo));
    }
    function lerItem(x) {
        if (!x || !/^tt\d+$/.test(x._id) || (x.type !== 'movie' && x.type !== 'series')) return null;
        var e = x.state || {}, ep = /:(\d+):(\d+)$/.exec(e.video_id || ''), parte = e.duration > 0 ? limita((e.timeOffset || 0) / e.duration, 0, 1) : 0, lista = !x.removed && !x.temp;
        if (x.removed && !x.temp) parte = 0;
        if (!lista && !(parte > 0)) return null;
        return { id: x._id, tipo: x.type, nome: x.name || '', capa: x.poster || '', min: Math.round((e.duration || 0) / 60000), parte: +parte.toFixed(4), t: ep ? +ep[1] : 0, e: ep ? +ep[2] : 0, quando: Date.parse(e.lastWatched || x._mtime) || 0, lista: lista };
    }
    function lerAddon(a) {
        var m = a.manifest || {}, r = null, url = a.transportUrl || '';
        (m.resources || []).forEach(function (x) { if (x === 'stream') r = m; else if (x && x.name === 'stream') r = { types: x.types || m.types, idPrefixes: x.idPrefixes || m.idPrefixes }; });
        if (!r || !/^https?:/.test(url) || /\/\/(127\.0\.0\.1|localhost)/.test(url)) return null;
        return { nome: m.name, base: url.replace(/\/manifest\.json.*$/, ''), tipos: r.types || [], prefixos: r.idPrefixes || [] };
    }
    function atualizaConta(chave, cb) {
        var itens = null, addons = null, parou = false;
        function junta(erro) {
            if (parou) return;
            if (erro) { parou = true; cb(erro); return; }
            if (!itens || !addons) return;
            conta = { chave: chave, itens: itens, addons: addons }; guarda('conta', conta); monta(); cb(null);
        }
        api('datastoreGet', { authKey: chave, collection: 'libraryItem', ids: [], all: true }, function (e, r) { if (!e) itens = r.map(lerItem).filter(Boolean); junta(e); });
        api('addonCollectionGet', { type: 'AddonCollectionGet', authKey: chave, update: true }, function (e, r) { if (!e) addons = (r.addons || []).map(lerAddon).filter(Boolean); junta(e); });
    }
    function saiDaConta() { conta = null; guarda('conta', null); cacheLinks = {}; monta(); }
    // Junta a conta (ou os exemplos) com o que foi visto nesta TV; vale o mais recente.
    function monta() {
        var mapa = {}, base = conta ? conta.itens : EXEMPLO, l = conta ? base.filter(function (x) { return x.lista; }).sort(recente).map(function (x) { return x.id; }) : EXEMPLO_LISTA.slice();
        function recente(a, b) { return b.quando - a.quando; }
        function conhece(f) { if (f && f.id && !TITULOS[f.id]) TITULOS[f.id] = { id: f.id, tipo: f.tipo, nome: f.nome, frase: f.frase || '', ano: f.ano || '', min: f.min || 0, nota: f.nota || '', capa: f.capa }; }
        base.forEach(function (x) { if (conta) conhece(x); mapa[x.id] = { id: x.id, parte: x.parte, t: x.t, e: x.e, quando: x.quando }; });
        Object.keys(progresso).forEach(function (id) { var g = progresso[id]; conhece(g.ficha); if (!mapa[id] || mapa[id].quando <= g.quando) mapa[id] = g; });
        Object.keys(naLista).forEach(function (id) { var k = l.indexOf(id); if (k >= 0) l.splice(k, 1); if (naLista[id]) { conhece(naLista[id]); l.unshift(id); } });
        andamento = Object.keys(mapa).map(function (id) { return mapa[id]; }).filter(function (a) { return a.parte > 0.005 && a.parte < 0.95; }).sort(recente).slice(0, 20);
        minhaLista = l.slice(0, 80);
    }
    function resumo(t) { return { id: t.id, tipo: t.tipo, nome: t.nome, frase: t.frase, ano: t.ano, min: t.min, nota: t.nota, capa: t.capa }; }
    function andou(id) { for (var i = 0; i < andamento.length; i++) if (andamento[i].id === id) return andamento[i]; return null; }
    function salvaAndamento(t, parte, ep, cod) {
        progresso[t.id] = { cod: cod, id: t.id, parte: +parte.toFixed(4), t: ep ? ep[0] : 0, e: ep ? ep[1] : 0, quando: Date.now(), ficha: resumo(t) };
        guarda('progresso', progresso); monta();
    }
    function mudaLista(t) { naLista[t.id] = minhaLista.indexOf(t.id) >= 0 ? false : resumo(t); guarda('naLista', naLista); monta(); }

    // ---- Links ----
    var cacheLinks = {}, LINKS_NA_TELA = 20;
    function resolucao(x) { return /2160p|\b4k\b|\buhd\b/i.test(x) ? '4K' : /1080p/i.test(x) ? '1080p' : /720p/i.test(x) ? '720p' : /480p|576p|dvd|\bsd\b/i.test(x) ? '480p' : ''; }
    function lerLink(s, serie) {
        var h = s.behaviorHints || {}, resto = [s.title, s.description, h.filename].join('\n'), tudo = (s.name || '') + '\n' + resto, m;
        if ((!s.infoHash && !/^https?:/.test(s.url || '')) || h.proxyHeaders) return null;
        var l = { hash: s.infoHash && s.infoHash.toLowerCase(), idx: s.fileIdx, arquivo: h.filename, trackers: s.sources || [], url: s.infoHash ? '' : s.url };
        l.nome = (h.filename || s.title || s.description || '').split('\n')[0].trim();
        l.res = resolucao(s.name || '') || resolucao(resto);
        l.h265 = /x265|h[. ]?265|hevc/i.test(tudo); l.pt = /dublado|dual.?[aá]udio|🇧🇷|🇵🇹/i.test(tudo);
        // Medido nesta TV: DTS e TrueHD tocam sem som nenhum.
        l.mudo = /\bdts\b|dts-?(hd|x)|true-?hd/i.test(tudo);
        m = /👤\s*(\d+)/.exec(tudo) || /seed(?:er)?s?\D{0,3}(\d+)/i.exec(tudo); l.fontes = m ? +m[1] : null;
        m = /([\d.,]+)\s*(GB|MB)/i.exec(tudo); l.gb = h.videoSize ? h.videoSize / 1e9 : m ? parseFloat(m[1].replace(',', '.')) / (/mb/i.test(m[2]) ? 1000 : 1) : 0;
        // O melhor para a sala: 1080p, arquivo de tamanho médio, bastante gente enviando.
        var g = serie ? l.gb * 2.5 : l.gb, n = { '1080p': 60, '720p': 40, '4K': 30, '480p': 10 }[l.res] || 15;
        if (g) n += g > 14 ? -30 : g > 7 ? 0 : g >= 1.4 ? 20 : g < 0.6 ? -10 : 5;
        if (l.url) n += 20; else if (l.fontes !== null) n += l.fontes ? Math.min(40, 14 * Math.log(1 + l.fontes) / Math.LN10) - (l.fontes < 5 ? 25 : 0) : -80;
        if (l.mudo) n -= 200;
        if (/\bav1\b/i.test(tudo)) n -= 200;
        if (/\b(cam(rip)?|hdcam|telesync|hd-?ts|tsrip|telecine|screener)\b/i.test(tudo)) n -= 120;
        if (/\bdv\b|dovi|dolby.?vision/i.test(tudo)) n -= 40;
        if (/\b3d\b/i.test(tudo)) n -= 100;
        l.nota = n; return l;
    }
    // O link é o arquivo (torrent e número do arquivo, ou endereço), nunca o nome nem a posição na lista. O código curto vai ao celular.
    function codigoLink(l) { var x = l.hash ? l.hash + ':' + l.idx : l.url, h = 5381; for (var k = 0; k < x.length; k++) h = (h * 33 ^ x.charCodeAt(k)) >>> 0; return h.toString(36); }
    function posicaoLink(links, cod) { for (var k = 0; k < links.length; k++) if (codigoLink(links[k]) === cod) return k; return -1; }
    // Continuar abre o mesmo arquivo de antes, se ele ainda estiver na lista.
    function linkDeAntes(t, ep, links) { var g = progresso[t.id]; return g && g.cod && (!ep || g.t === ep[0] && g.e === ep[1]) ? Math.max(0, posicaoLink(links, g.cod)) : 0; }
    function idVideo(t, ep) { return t.id + (t.tipo === 'series' ? ':' + ep[0] + ':' + ep[1] : ''); }
    function buscaLinks(t, ep, cb) {
        var id = idVideo(t, ep), c = cacheLinks[id];
        if (c && Date.now() - c.quando < 600000) { cb(c.links); return; }
        var addons = !conta ? [] : conta.addons.filter(function (a) { return a.tipos.indexOf(t.tipo) >= 0 && (!a.prefixos.length || a.prefixos.some(function (p) { return id.indexOf(p) === 0; })); });
        var links = t.id === LIVRE_ID ? [LIVRE] : [], vistos = {}, faltam = addons.length, fim = false, erros = 0;
        function fecha() {
            if (fim) return; fim = true;
            links.sort(function (a, b) { return b.nota - a.nota; });
            if (links.length) cacheLinks[id] = { quando: Date.now(), links: links };
            cb(links, erros && erros === addons.length);
        }
        if (!faltam) { fecha(); return; }
        achaMotor(function () {});
        addons.forEach(function (a) {
            pedeJson(a.base + '/stream/' + t.tipo + '/' + encodeURIComponent(id) + '.json', function (erro, j) {
                if (erro) erros++;
                ((j && j.streams) || []).forEach(function (s) { var l = lerLink(s, t.tipo === 'series'), k = l && (l.hash ? l.hash + l.idx : l.url); if (l && !vistos[k]) { vistos[k] = 1; links.push(l); } });
                if (!--faltam) fecha(); else if (links.length) setTimeout(fecha, 4000);
            }, 20000);
        });
    }
    function tamanhoDe(l) { return !l.gb ? '' : l.gb < 1 ? Math.round(l.gb * 1000) + ' MB' : String(l.gb.toFixed(1)).replace('.', ',') + ' GB'; }
    function fontesDe(l) { return l.fontes === null || l.fontes === undefined ? '' : l.fontes + (l.fontes === 1 ? ' fonte' : ' fontes'); }
    function descreve(l) { return [l.res, l.pt ? 'português' : '', tamanhoDe(l), fontesDe(l), l.mudo ? 'sem som' : ''].filter(Boolean).join(', '); }
    // O celular mostra a mesma lista: nome à esquerda, tamanho e fontes à direita.
    function nomeLink(l) { return (l.res || 'Link') + (l.pt ? ', português' : ''); }
    function ladoLink(l) { return [tamanhoDe(l), l.mudo ? 'sem som' : fontesDe(l)].filter(Boolean).join(', '); }
    // A lista do Stremio não traz duração. Ela é lida do próprio arquivo quando ele abre, e fica guardada para as próximas vezes.
    var duracoes = le('duracoes', []);
    function duracaoDe(l) { var c = codigoLink(l); for (var k = 0; k < duracoes.length; k++) if (duracoes[k][0] === c) return duracoes[k][1]; return 0; }
    function guardaDuracao(l, s) {
        var c = codigoLink(l); if (!(s > 0 && isFinite(s)) || duracaoDe(l) === Math.round(s)) return false;
        duracoes = [[c, Math.round(s)]].concat(duracoes.filter(function (x) { return x[0] !== c; })).slice(0, 300); guarda('duracoes', duracoes); return true;
    }
    function textoDuracao(s) { return s ? 'Duração ' + relogio(s * 1000) : 'Duração ao abrir'; }
    function painelDeLinks(links, qual, escolhe) {
        var p = new Painel('Links', links.slice(0, LINKS_NA_TELA).map(function (l, k) {
            return { nome: nomeLink(l), sub: textoDuracao(duracaoDe(l)), lado: ladoLink(l), escolhida: function () { return k === qual; }, faz: function () { escolhe(k); } };
        }), Math.min(qual, LINKS_NA_TELA - 1));
        p.no.classList.add('largo'); return p;
    }

    // ---- Motor: programa de fundo do app instalado, junta o torrent na memória desta TV ----
    var MOTOR = 'http://127.0.0.1:11471', INSTALADO = location.protocol === 'file:' && !!(window.tizen && window.tizen.application && window.tizen.ApplicationControl), motorFila = null, motorFora = 0, motorVersao = 0, noMotor = null;
    function espiaMotor(cb) { pedeJson(MOTOR + '/stats.json', function (e, j) { if (!e && j && j.motor) motorVersao = j.versao; cb(!e && j && j.motor ? j : null); }, 1500); }
    // Um filme por vez no motor. Antes da versão 3 não existe /remove, e o pedido abriria o filme de novo.
    function soNoMotor(hash) { var h = noMotor; noMotor = hash; if (h && h !== hash && motorVersao > 2) pede(MOTOR + '/' + h + '/remove', function () {}, 4000); }
    function achaMotor(cb) {
        if (!INSTALADO || motorFora && Date.now() - motorFora < 600000) { cb(null); return; }
        if (motorFila) { motorFila.push(cb); return; }
        motorFila = [cb];
        function fim(b) { var f = motorFila; if (!f) return; motorFila = null; motorFora = b ? 0 : Date.now(); f.forEach(function (g) { g(b); }); }
        espiaMotor(function (j) {
            if (j) { fim(MOTOR); return; }
            var ini = Date.now();
            try { window.tizen.application.launchAppControl(new window.tizen.ApplicationControl('http://tizen.org/appcontrol/operation/service'), 'RNCinema01.Motor', function () {}, function () { fim(null); }, null); } catch (e) { fim(null); return; }
            (function espera() {
                espiaMotor(function (k) {
                    if (!motorFila) return;
                    if (k) fim(MOTOR); else if (Date.now() - ini > 12000) { guardaMotor(null); fim(null); } else setTimeout(espera, 400);
                });
            })();
        });
    }
    // O motor novo vai para a pasta privada do app e vale na próxima vez que ele ligar. Se não ligar, a cópia é apagada e volta o do pacote.
    function guardaMotor(texto) {
        try {
            window.tizen.filesystem.resolve('wgt-private', function (d) {
                try { d.deleteFile(d.fullPath + '/motor.js', grava, grava); } catch (e) { grava(); }
                function grava() { if (texto) try { d.createFile('motor.js').openStream('w', function (s) { s.write(texto); s.close(); }, function () {}, 'UTF-8'); } catch (e) {} }
            }, function () {}, 'rw');
        } catch (e) {}
    }
    function atualizaMotor() {
        achaMotor(function (b) {
            if (b) espiaMotor(function (j) {
                if (j) pede('https://raw.githubusercontent.com/raphaelnascimentocom/tv-stremio/motor/servico.js?t=' + Date.now(), function (erro, x) { var m = !erro && /ligaMotor\.versao = (\d+);/.exec(x); if (m && +m[1] > j.versao) guardaMotor(x.replace(/\nligaMotor\([^\n]*\);\s*$/, '\n')); }, 60000);
            });
        });
    }

    // ---- Mac: o servidor do Stremio, para quando a TV não dá conta ----
    var mac = le('mac', '192.168.0.107'), macVisto = 0, macFila = null;
    function urlMac(ip) { return 'http://' + ip + ':11470'; }
    function testa(ip, ms, g) { pedeJson(urlMac(ip) + '/stats.json', function (e) { g(!e); }, ms); }
    // O servidor só fecha sozinho o filme que chegou a tocar. Abandonado antes disso, ele baixa tudo para ninguém e afoga a rede da casa: o app manda fechar.
    // A lista fica guardada para valer também quando a TV é desligada no meio. O que já baixou continua no Mac.
    var abertos = le('abertos', []), noMac = null;
    function soNoMac(hash) {
        noMac = hash;
        if (hash && abertos.indexOf(hash) < 0) { abertos.push(hash); abertos = abertos.slice(-20); guarda('abertos', abertos); }
        abertos.forEach(function (h) {
            if (h !== noMac) pede(urlMac(mac) + '/' + h + '/remove', function (erro) { if (!erro && h !== noMac) { abertos = abertos.filter(function (x) { return x !== h; }); guarda('abertos', abertos); } }, 8000);
        });
    }
    setTimeout(function () { if (!noMac) soNoMac(null); }, 2500);
    function achaMac(cb) {
        if (macVisto && Date.now() - macVisto < 300000) { cb(urlMac(mac)); return; }
        if (macFila) { macFila.push(cb); return; }
        macFila = [cb];
        function fim(ip) { var f = macFila; macFila = null; if (ip) { mac = ip; macVisto = Date.now(); guarda('mac', ip); } f.forEach(function (g) { g(ip && urlMac(ip)); }); }
        testa(mac, 3000, function (ok) {
            if (ok) { fim(mac); return; }
            // O endereço do Mac muda quando o roteador reinicia: procura na rede de casa.
            var n = 1, vivos = 0, achou = false;
            function mais() {
                if (achou) return;
                if (n > 253) { if (!vivos) fim(null); return; }
                var ip = '192.168.0.' + ++n; vivos++;
                testa(ip, 2500, function (bom) { vivos--; if (bom && !achou) { achou = true; fim(ip); } else mais(); });
            }
            for (var k = 0; k < 40; k++) mais();
        });
    }
    function endereco(l, base) {
        var q = l.trackers.slice(0, 20).map(function (x) { return 'tr=' + encodeURIComponent(x); }), semIdx = l.idx === undefined || l.idx === null;
        if (semIdx && l.arquivo) q.push('f=' + encodeURIComponent(l.arquivo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
        return base + '/' + l.hash + '/' + (semIdx ? -1 : l.idx) + (q.length ? '?' + q.join('&') : '');
    }
    function titulo(id) { return TITULOS[id]; }
    function linhas() {
        var l = [];
        if (andamento.length) l.push({ nome: 'Continuar', continuar: true, ids: andamento.map(function (a) { return a.id; }) });
        l.push({ nome: 'Filmes', ids: FILMES }, { nome: 'Séries', ids: SERIES });
        if (minhaLista.length) l.push({ nome: 'Minha lista', ids: minhaLista });
        l.forEach(function (x) { x.ids = x.ids.filter(titulo); });
        return l.filter(function (x) { return x.ids.length; });
    }
    function falta(t) { var a = andou(t.id); return duracao((t.min || 90) * (1 - (a ? a.parte : 0))); }
    function episodioDe(a) { return 'T' + a.t + ' E' + a.e; }

    // ---- Partes fixas do palco ----
    var palco = $('#palco'), tela = $('#tela'), fala = $('#fala');
    function escala() {
        var z = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
        palco.style.transform = z === 1 ? '' : 'translate(' + (window.innerWidth - 1920 * z) / 2 + 'px,' + (window.innerHeight - 1080 * z) / 2 + 'px) scale(' + z + ')';
    }
    window.addEventListener('resize', escala); escala();
    function bateRelogio() { var h = hora(new Date()), n = $('.ceu .hora'); $('#relogio').textContent = h; if (n && n.textContent !== h) n.textContent = h; }
    setInterval(bateRelogio, 10000); bateRelogio();
    function diz(texto) { if (fala.textContent !== texto) fala.textContent = texto || ''; }

    // Primeiro a cena pequena (uns 20 KB), que chega na hora. A de 1920 px é o que mais pesa nesta TV: só entra quando o foco para.
    var fundos = document.querySelectorAll('#fundo img'), fundoVez = 0, fundoId = null, fundoInteiro = null, fundoPequeno = null, fundoTimer = null;
    function fundo(id, ja) {
        if (id === fundoId) return;
        fundoId = id; clearTimeout(fundoTimer);
        if (id === fundoInteiro) return;
        fundoTimer = setTimeout(function () {
            poeFundo(id, 'background/small', function () { fundoPequeno = id; depoisDaAbertura(function () { if (id === fundoId) fundoTimer = setTimeout(function () { poeFundo(id, 'background/medium'); }, ja ? 0 : 700); }); });
        }, ja ? 0 : 160);
    }
    function poeFundo(id, tipo, depois) {
        var entra = fundos[1 - fundoVez], sai = fundos[fundoVez];
        entra.onload = function () {
            if (fundoId !== id) return;
            entra.onload = null; entra.classList.add('acesa'); sai.classList.remove('acesa'); fundoVez = 1 - fundoVez; fundoInteiro = depois ? null : id;
            if (depois) depois();
        };
        insiste(entra, arte(tipo, id), 6, function () { if (fundoId === id && depois) { sai.classList.remove('acesa'); fundoInteiro = null; depois(); } });
    }

    // O logotipo do filme no lugar do nome. Sem logotipo, fica o nome escrito.
    function logotipo(classe) {
        var n = el('div', 'logo ' + (classe || '')), img = el('img'), nome = el('div', 'nome'), id = null, timer = null;
        img.alt = ''; img.crossOrigin = 'anonymous'; por(n, img, nome);
        // Alguns pesam 700 KB: na navegação rápida (ms) só busca quando o foco para. Demorou, mostra o nome enquanto espera.
        n.usa = function (t, chegou, ms) {
            if (id === t.id) return;
            id = t.id; img.className = ''; nome.textContent = ''; clearTimeout(timer);
            function escreve() { if (id === t.id && !img.className) nome.textContent = t.nome; }
            timer = setTimeout(function () {
                img.onload = function () { if (id !== t.id) return; clearTimeout(timer); nome.textContent = ''; img.className = escuro(img, t.id) ? 'acesa clara' : 'acesa'; if (chegou) chegou(); };
                insiste(img, arte('logo/medium', t.id), 3); var erro = img.onerror;
                img.onerror = function () { escreve(); erro(); };
                timer = setTimeout(escreve, 1500);
            }, ms || 0);
        };
        return n;
    }
    // Logotipo escuro de um tom só some na cena escura e vira branco. Com desenho ou vários tons fica como veio: pintado, vira mancha.
    // Mede luz e variação numa cópia de 80 px, uma vez por filme. A TV ignora o perfil de cor do arquivo e mede uns 15 pontos diferente do Mac.
    var escuros = {};
    function escuro(img, id) {
        if (escuros[id] === undefined) { escuros[id] = medeEscuro(img); }
        return escuros[id];
    }
    function medeEscuro(img) {
        try {
            var c = document.createElement('canvas'), g = c.getContext('2d'), d, i, l, luz = 0, quad = 0, n = 0; c.width = 80; c.height = 31; g.drawImage(img, 0, 0, 80, 31); d = g.getImageData(0, 0, 80, 31).data;
            for (i = 0; i < d.length; i += 4) if (d[i + 3] > 90) { l = .21 * d[i] + .72 * d[i + 1] + .07 * d[i + 2]; luz += l; quad += l * l; n++; }
            luz /= n || 1; return n && luz < 105 && Math.sqrt(quad / n - luz * luz) < 30 ? 1 : 0;
        } catch (e) { return 0; }
    }

    // ---- Céu: fase da lua (conta feita aqui, sem internet), temperatura (vem do painel) e hora ----
    var DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'], clima = le('clima', null);
    function faseLua(ms) { var f = ((ms - Date.UTC(2000, 0, 6, 18, 14)) / 86400000 / 29.530588) % 1; return f < 0 ? f + 1 : f; }
    function nomeLua(f) { return f < .035 || f > .965 ? 'Lua nova' : f < .465 ? 'Lua crescente' : f < .535 ? 'Lua cheia' : 'Lua minguante'; }
    // Chapada, como os outros ícones: disco apagado e a parte acesa por cima. Visto do sul, a minguante acende à direita.
    function lua(f) {
        var c = Math.cos(f * 2 * Math.PI), s = el('span', 'lua'), luz = 'M0-10A10 10 0 0 1 0 10A' + Math.max(.01, Math.abs(c) * 10).toFixed(2) + ' 10 0 0 ' + (c < 0 ? 1 : 0) + ' 0-10Z';
        s.innerHTML = '<svg viewBox="-11 -11 22 22" aria-hidden="true"><circle r="10" class="sombra"/><g transform="rotate(24)' + (f < .5 ? ' scale(-1 1)' : '') + '"><path d="' + luz + '"/></g><g class="crateras"><circle cx="3.6" cy="-3.8" r="2.3"/><circle cx="-1.6" cy="1.6" r="1.6"/><circle cx="4.4" cy="4" r="1.3"/></g></svg>';
        return s;
    }
    function ceu() {
        var agora = new Date(), f = faseLua(agora.getTime()), c = el('div', 'ceu'), graus = clima && Date.now() - clima.em < 7200000 ? clima.graus + '°' : '';
        return por(c, lua(f), por(el('div', 'par'), graus && el('b', '', graus), el('span', '', nomeLua(f))), por(el('div', 'par'), el('b', 'hora', hora(agora)), el('span', '', DIAS[agora.getDay()])));
    }

    function cartaz(t, x, w, h, comBarra) {
        var n = el('div', 'cartaz');
        n.style.cssText = 'left:' + x + 'px;width:' + w + 'px;height:' + h + 'px';
        por(n, el('div', 'nome', t.nome));
        var a = comBarra && andou(t.id);
        if (a) { var b = el('div', 'andou'), i = el('i'); i.style.transform = 'scaleX(' + a.parte + ')'; n.barra = por(b, i); por(n, b); }
        n.acende = function () {
            if (n.img) return;
            n.img = el('img'); n.img.alt = ''; n.img.width = w; n.img.height = h;
            insiste(n.img, t.capa || arte('poster/small', t.id), 8);
            n.insertBefore(n.img, n.barra || null);
        };
        return n;
    }

    // Trilho horizontal: o item em foco encosta na margem esquerda até a ponta da fila.
    function Trilho(ids, op) {
        var eu = this, passo = op.w + op.vao;
        this.i = 0; this.n = ids.length;
        this.no = el('div', 'janela');
        this.no.style.cssText = 'left:0;width:' + (op.largura || 1920) + 'px;top:' + op.topo + 'px;height:' + (op.h * (op.moldura ? 1.09 : 1) + 2 * op.folga) + 'px';
        this.fita = el('div', 'trilho'); this.fita.style.top = op.folga + 'px';
        por(this.no, this.fita);
        this.itens = ids.map(function (id, k) { var c = op.faz(id, op.margem + k * passo, k); clique(c, function () { op.clicou(k); }); por(eu.fita, c); return c; });
        var moldura = op.moldura && el('div', 'moldura');
        if (moldura) { moldura.style.cssText = 'left:-' + (op.w * 0.045 + 8) + 'px;top:-8px;width:' + (op.w * 1.09 + 16) + 'px;height:' + (op.h * 1.09 + 16) + 'px'; por(this.fita, moldura); }
        var max = Math.max(0, op.margem * 2 + ids.length * passo - op.vao - (op.largura || 1920));
        this.apaga = function () { eu.itens[eu.i].classList.remove('foco'); if (moldura) moldura.classList.remove('acesa'); };
        this.vai = function (i, foco) {
            eu.i = limita(i, 0, eu.n - 1);
            eu.fita.style.transform = 'translateX(' + -Math.min(max, eu.i * passo) + 'px)';
            if (moldura) { moldura.style.transform = 'translateX(' + (op.margem + eu.i * passo) + 'px)'; moldura.classList.toggle('acesa', !!foco); }
            eu.itens.forEach(function (c, k) {
                c.classList.toggle('foco', !!foco && k === eu.i);
                if (c.acende && Math.abs(k - eu.i) < op.visiveis) c.acende();
            });
        };
    }
    function clique(n, f) { n.addEventListener('click', function (e) { e.stopPropagation(); f(); }); }

    // ---- Pilha de telas ----
    var pilha = [];
    function atual() { return pilha[pilha.length - 1]; }
    function mostra(t) {
        tela.textContent = '';
        document.body.className = t.classe || '';
        por(tela, t.no);
        if (t.entra) t.entra();
    }
    function abre(t) { if (fimDaAbertura) fimDaAbertura(); if (atual() && atual().sai) atual().sai(); pilha.push(t); mostra(t); }
    function volta() {
        if (pilha.length < 2) return;
        var t = pilha.pop(); if (t.sai) t.sai();
        mostra(atual());
    }

    // ---- Módulos do TizenBrew ----
    // Só dentro do TizenBrew: liga o programa de um módulo do mesmo repositório e abre a página dele, sem digitar o nome na TV.
    var NO_BREW = location.protocol === 'http:' && location.port === '8081', indo = false;
    function vaiAoModulo(ramo, frase) {
        if (indo) return; indo = true; atual().avisa(frase);
        var nome = 'gh/raphaelnascimentocom/tv-stremio@' + ramo, w, limite = setTimeout(vai, 5000);
        function vai() { clearTimeout(limite); location.href = 'http://127.0.0.1:8081/module/' + encodeURIComponent(nome) + '/index.html'; }
        try { w = new WebSocket('ws://127.0.0.1:8081'); } catch (e) { return; }
        w.onopen = function () { w.send(JSON.stringify({ type: 6, payload: { fullName: nome, serviceFile: 'servico.js' } })); setTimeout(vai, 500); };
    }
    function instala() { vaiAoModulo('instala', 'Abrindo o instalador'); }

    // ---- Início: a cena do filme em foco, o logotipo dele e uma fila de cartazes por vez ----
    var ALTURA = 560;
    function Inicio() {
        var eu = this, L, linha = 0, col = {}, noTopo = -1, topo = [], trilhos = [], fita, abas, logo, dados, oi, menu = null, sair = 0;
        this.classe = 'no-inicio';
        this.no = el('section', 'parede');
        this.entra = function () {
            L = linhas(); if (!L[linha]) linha = 0; linha = limita(linha, 0, L.length - 1);
            eu.no.textContent = ''; menu = null;
            fita = el('div', 'prateleiras'); abas = el('div', 'abas'); logo = logotipo(); dados = el('div', 'dados'); oi = el('div', 'oi', saudacao());
            trilhos = L.map(function (x, l) {
                var d = el('div', 'linha'); d.style.top = 598 + l * ALTURA + 'px';
                var t = new Trilho(x.ids, { w: 240, h: 360, vao: 36, margem: 96, folga: 30, topo: 0, visiveis: 8, moldura: true,
                    faz: function (id, px) { return cartaz(titulo(id), px, 240, 360, x.continuar); },
                    clicou: function (k) { noTopo = -1; linha = l; col[x.nome] = k; foca(); abreFicha(); } });
                por(fita, por(d, t.no));
                var aba = el('span', '', x.nome); clique(aba, function () { noTopo = -1; linha = l; foca(); }); por(abas, aba);
                return { d: d, t: t };
            });
            var caixa = el('div', 'topo'), bMenu = por(el('div', 'botao redondo marca'), el('i')); bMenu.setAttribute('aria-label', 'Menu');
            topo = [[botaoIcone('lupa', 'Buscar'), function () { abre(new Busca()); }], [bMenu, abreMenu]].map(function (b, k) {
                b[0].abre = b[1]; clique(b[0], function () { noTopo = k; foca(); b[1](); }); por(caixa, b[0]); return b[0];
            });
            por(eu.no, fita, logo, dados, abas, oi, ceu(), caixa);
            foca();
        };
        this.avisa = function (x) { oi.textContent = x; diz(x); };
        function coluna() { return limita(col[L[linha].nome] || 0, 0, L[linha].ids.length - 1); }
        function abreFicha() { abre(new Ficha(titulo(L[linha].ids[coluna()]))); }
        function abreMenu() {
            menu = new Painel('Menu', [
                { nome: 'Celular', lado: chaveTv ? 'Ligado' : 'Ligar', faz: function () { abre(new Celular()); } },
                { nome: 'Legenda', lado: function () { return TAMANHOS[le('tamanho', 1)][0]; }, muda: function (d) { guarda('tamanho', (le('tamanho', 1) + d + TAMANHOS.length) % TAMANHOS.length); } },
                { nome: 'Conta', lado: conta ? 'Stremio' : 'Entrar', faz: function () { abre(new Conta()); } }
            ].concat(NO_BREW ? [{ nome: 'Instalar', faz: instala }] : []), 0);
            por(eu.no, menu.no); foca(); menu.abre();
        }
        function foca() {
            topo.forEach(function (n, k) { n.classList.toggle('foco', k === noTopo && !menu); });
            fita.style.transform = 'translateY(' + -linha * ALTURA + 'px)';
            trilhos.forEach(function (x, l) {
                x.d.style.visibility = Math.abs(l - linha) < 2 ? 'visible' : 'hidden';
                x.d.style.opacity = l === linha ? 1 : 0; abas.children[l].className = l === linha ? 'ativa' : '';
                if (Math.abs(l - linha) < 2) x.t.vai(col[L[l].nome] || 0, l === linha && noTopo < 0);
                else x.t.apaga();
            });
            var t = titulo(L[linha].ids[coluna()]), a = L[linha].continuar && andou(t.id), f = a ? [(a.t ? episodioDe(a) + ', faltam ' : 'Faltam ') + falta(t)] : fatos(t);
            fundo(t.id); logo.usa(t, null, 300); mostraFatos(dados, f, t.nome);
            if (oi.textContent !== saudacao()) oi.textContent = saudacao();
            diz(menu ? 'Menu' : noTopo >= 0 ? topo[noTopo].getAttribute('aria-label') : t.nome + '\n' + f.join(', '));
        }
        this.tecla = function (k) {
            if (menu) { menu.tecla(k); return; }
            if (k === OK) { if (noTopo >= 0) topo[noTopo].abre(); else abreFicha(); return; }
            if (k === BAIXO) { if (noTopo >= 0) noTopo = -1; else linha = Math.min(L.length - 1, linha + 1); }
            else if (k === CIMA) { if (linha) linha--; else if (noTopo < 0) noTopo = 0; }
            else if (noTopo >= 0) noTopo = limita(noTopo + (k === DIR ? 1 : -1), 0, topo.length - 1);
            else col[L[linha].nome] = limita(coluna() + (k === DIR ? 1 : -1), 0, L[linha].ids.length - 1);
            foca();
        };
        // Voltar no início: fecha o menu, sobe à primeira linha e, duas vezes seguidas, fecha o app na TV.
        this.volta = function () {
            if (menu) { menu.fecha(); menu = null; foca(); return true; }
            if (linha || noTopo >= 0) { linha = 0; noTopo = -1; foca(); return true; }
            if (Date.now() - sair < 3000) { try { window.tizen.application.getCurrentApplication().exit(); } catch (e) {} return true; }
            sair = Date.now(); eu.avisa('Voltar de novo para sair');
            setTimeout(function () { if (atual() === eu && Date.now() - sair >= 2900) foca(); }, 3000);
            return true;
        };
    }
    function fatos(t) {
        var f = [];
        if (t.ano) f.push(t.ano);
        if (t.min) f.push(t.tipo === 'series' ? duracao(t.min) + ' por episódio' : duracao(t.min));
        if (t.nota) f.push('nota ' + String(t.nota).replace('.', ','));
        return f;
    }
    function mostraFatos(no, l, nome) { no.textContent = ''; if (nome) por(no, el('span', 'nome-br', nome)); l.forEach(function (x) { por(no, el('span', '', x.charAt(0).toUpperCase() + x.slice(1))); }); }

    // ---- Ficha ----
    function Ficha(t) {
        var eu = this, serie = t.tipo === 'series', zona = 0, i = 0, acoes = [], botoes = [], painel = null, links = null, linksDe = '', link = 0, fixo = null;
        var temporadas = [], tempI = 0, eps = [], trilhoEp = null, caixaEp = null, cancela = null, epI = 0;
        this.no = el('section', 'ficha' + (serie ? ' serie' : ''));
        var f = el('div', 'fatos'), barra = el('div', 'acoes'), caixaTemp = el('div', 'temporadas');
        var logo = logotipo();
        por(this.no, el('h1', '', t.nome), logo, f, el('p', 'frase', t.frase || ''), barra);
        mostraFatos(f, fatos(t), t.nome); logo.usa(t, function () { eu.no.classList.add('com-logo'); });

        this.entra = function () { document.body.className = ''; fundo(t.id, true); montaAcoes(); if (serie) montaTemporadas(); else completa(); carregaLinks(); foca(); };
        this.sai = function () { if (cancela) cancela(); };

        function epAtual() { var a = andou(t.id); return a && a.t ? [a.t, a.e] : temporadas.length ? [temporadas[0], 1] : [1, 1]; }
        this.toca = function () { toca(false); };
        function toca(doZero, ep) {
            if (!conta && t.id !== LIVRE_ID) { abre(new Conta()); return; }
            ep = serie ? ep || epAtual() : null;
            abre(new Player(t, doZero ? 0 : (andou(t.id) || { parte: 0 }).parte, ep, fixo && linksDe === idVideo(t, ep) ? fixo : null));
        }
        function carregaLinks() {
            var ep = serie ? epAtual() : null, id = idVideo(t, ep);
            if (id !== linksDe) { linksDe = id; links = null; link = 0; fixo = null; }
            buscaLinks(t, ep, function (l) { if (linksDe !== id) return; links = l; link = fixo ? Math.max(0, posicaoLink(l, codigoLink(fixo))) : linkDeAntes(t, ep, l); if (atual() === eu && !painel) foca(); });
        }
        function situacao() { return !links ? 'Procurando links' : links.length ? descreve(links[link]) : conta ? 'Nenhum link encontrado' : 'Entre na sua conta para ver os links'; }
        // Título que veio da conta ou da busca chega sem ano, duração e nota.
        function usaMeta(m) {
            t.ano = t.ano || String(m.releaseInfo || m.year || '').slice(0, 4); t.min = t.min || parseInt(m.runtime, 10) || 0; t.nota = t.nota || m.imdbRating || '';
            if (atual() === eu) { mostraFatos(f, fatos(t), t.nome); foca(); }
        }
        function completa() { if (!t.ano || !t.min) pedeJson(META + '/meta/movie/' + t.id + '.json', function (e, j) { if (j && j.meta) usaMeta(j.meta); }); }
        function montaAcoes() {
            var a = andou(t.id), termina = function (parte) { return function () { return 'Termina às ' + hora(new Date(Date.now() + (t.min || 90) * 60000 * (1 - parte))); }; };
            acoes = [{ nome: a ? 'Continuar' + (a.t ? ' ' + episodioDe(a) : '') : 'Assistir' + (serie ? ' T1 E1' : ''), faz: function () { toca(false); }, diz: termina(a ? a.parte : 0) }];
            if (a) acoes.push({ nome: 'Do começo', faz: function () { toca(true); }, diz: termina(0) });
            acoes.push({ nome: 'Trocar link', faz: abrePainel, diz: situacao });
            acoes.push({ nome: 'Minha lista', liga: function () { return minhaLista.indexOf(t.id) >= 0; }, faz: function () {
                mudaLista(t); foca();
            }, diz: function () { return minhaLista.indexOf(t.id) >= 0 ? 'Na sua lista' : 'Fora da sua lista'; } });
            barra.textContent = '';
            botoes = acoes.map(function (x, k) { var b = el('div', 'botao', x.nome); if (!k) b.insertBefore(icone('toca'), b.firstChild); clique(b, function () { zona = 0; i = k; foca(); x.faz(); }); por(barra, b); return b; });
            i = limita(i, 0, acoes.length - 1);
        }

        function montaTemporadas() {
            por(eu.no, caixaTemp);
            if (t.todos) { usaEpisodios(t.todos); return; }
            // O catálogo só traz 20 episódios; a lista inteira vem da ficha da série.
            caixaTemp.textContent = ''; por(caixaTemp, el('div', 'rotulo', 'Carregando episódios'));
            var n = 0;
            (function busca() { cancela = pedeJson(META + '/meta/series/' + t.id + '.json', function (erro, j) {
                if (erro || !j || !j.meta || !j.meta.videos) { if (atual() !== eu) return; if (++n < 4) setTimeout(function () { if (atual() === eu) busca(); }, 2000); else { usaEpisodios(t.eps || []); foca(); } return; }
                usaMeta(j.meta); var agora = new Date().toISOString();
                t.todos = j.meta.videos.filter(function (v) { return v.season > 0 && (v.released || '9') <= agora; })
                    .map(function (v) { return [v.season, v.episode || v.number, v.name || v.title || '']; })
                    .sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
                if (atual() === eu) { usaEpisodios(t.todos); carregaLinks(); foca(); }
            }); })();
        }
        function usaEpisodios(lista) {
            var a = epAtual(), antes = temporadas[tempI];
            temporadas = lista.reduce(function (r, e) { if (r.indexOf(e[0]) < 0) r.push(e[0]); return r; }, []);
            tempI = Math.max(0, temporadas.indexOf(antes || a[0]));
            eu.lista = lista;
            caixaTemp.textContent = '';
            temporadas.forEach(function (n, k) { var b = el('div', 'botao', temporadas.length > 8 ? String(n) : 'Temporada ' + n); clique(b, function () { zona = 1; tempI = k; mostraTemporada(); foca(); }); por(caixaTemp, b); });
            mostraTemporada();
        }
        function mostraTemporada() {
            var a = andou(t.id);
            eps = eu.lista.filter(function (e) { return e[0] === temporadas[tempI]; });
            if (caixaEp) eu.no.removeChild(caixaEp);
            caixaEp = null; epI = 0;
            if (!eps.length) return;
            if (a && a.t === temporadas[tempI]) eps.forEach(function (e, k) { if (e[1] === a.e) epI = k; });
            trilhoEp = new Trilho(eps, { w: 400, h: 188, vao: 20, margem: 96, folga: 10, topo: 720, visiveis: 6, clicou: function (k) { zona = 2; epI = k; foca(); toca(true, eps[k]); },
                faz: function (e, x) {
                    var c = el('div', 'episodio'); c.style.left = x + 'px';
                    por(c, el('b', '', 'Episódio ' + e[1]), el('span', '', e[2]));
                    if (a && a.t === e[0] && a.e === e[1]) { var b = el('div', 'andou'), p = el('i'); p.style.transform = 'scaleX(' + a.parte + ')'; por(c, por(b, p)); }
                    return c;
                } });
            caixaEp = trilhoEp.no; por(eu.no, caixaEp);
        }

        function abrePainel() {
            if (!links || !links.length) { if (!conta) abre(new Conta()); return; }
            painel = painelDeLinks(links, link, function (k) { link = k; fixo = links[k]; fechaPainel(); });
            por(eu.no, painel.no); painel.abre(); diz('');
        }
        function fechaPainel() { painel.fecha(); painel = null; foca(); }

        function foca() {
            botoes.forEach(function (b, k) { b.classList.toggle('foco', zona === 0 && k === i); b.classList.toggle('ligado', !!acoes[k].liga && acoes[k].liga()); });
            Array.prototype.forEach.call(caixaTemp.children, function (b, k) { b.classList.toggle('foco', zona === 1 && k === tempI); b.classList.toggle('ligado', k === tempI); });
            if (trilhoEp && caixaEp) trilhoEp.vai(epI, zona === 2);
            if (zona === 0) diz(acoes[i].diz());
            else if (zona === 1) diz(eps.length + (eps.length === 1 ? ' episódio' : ' episódios'));
            else { var a = andou(t.id), e = eps[epI]; diz(a && a.t === e[0] && a.e === e[1] ? 'Faltam ' + falta(t) : 'Termina às ' + hora(new Date(Date.now() + (t.min || 45) * 60000))); }
        }
        this.volta = function () {
            if (painel) { fechaPainel(); return true; }
            if (zona) { zona = 0; foca(); return true; }
            return false;
        };
        this.tecla = function (k) {
            if (painel) { painel.tecla(k); return; }
            if (k === OK) {
                if (zona === 0) acoes[i].faz();
                else if (zona === 1) { zona = 2; foca(); }
                else { var a = andou(t.id), e = eps[epI]; toca(!(a && a.t === e[0] && a.e === e[1]), e); }
                return;
            }
            var d = k === DIR ? 1 : k === ESQ ? -1 : 0;
            if (d && zona === 0) i = limita(i + d, 0, acoes.length - 1);
            else if (d && zona === 1) { var n = limita(tempI + d, 0, temporadas.length - 1); if (n !== tempI) { tempI = n; mostraTemporada(); } }
            else if (d) epI = limita(epI + d, 0, eps.length - 1);
            else if (serie && eps.length) zona = limita(zona + (k === BAIXO ? 1 : -1), 0, 2);
            foca();
        };
    }

    // ---- Painel lateral (links, legenda) ----
    function Painel(nome, opcoes, inicio) {
        var eu = this, i = inicio || 0, nos, fita = el('div', 'fita'), janela = por(el('div', 'vista'), fita);
        this.no = por(el('div', 'painel'), el('h2', '', nome), janela);
        nos = opcoes.map(function (o, k) {
            var n = el('div', 'opcao' + (o.separa ? ' separa' : '')); n.lado = el('em'); por(n, n.lado, document.createTextNode(o.nome)); if (o.sub) { n.classList.add('dupla'); por(n, el('small', '', o.sub)); }
            clique(n, function () { i = k; eu.foca(); if (o.faz) o.faz(); });
            por(fita, n); return n;
        });
        this.foca = function () {
            var f = nos[i], sobra = f ? f.offsetTop + f.offsetHeight - 868 : 0; fita.style.transform = sobra > 0 ? 'translateY(-' + sobra + 'px)' : 'none';
            nos.forEach(function (n, k) { var o = opcoes[k]; n.classList.toggle('foco', k === i); n.classList.toggle('escolhida', !!o.escolhida && o.escolhida()); n.lado.textContent = typeof o.lado === 'function' ? o.lado() : o.lado || ''; });
        };
        this.abre = function () { eu.foca(); eu.no.offsetWidth; eu.no.classList.add('aberto'); };
        this.fecha = function () { eu.no.classList.remove('aberto'); setTimeout(function () { if (eu.no.parentNode) eu.no.parentNode.removeChild(eu.no); }, 240); };
        this.tecla = function (k) {
            var o = opcoes[i];
            if (k === CIMA || k === BAIXO) i = limita(i + (k === BAIXO ? 1 : -1), 0, opcoes.length - 1);
            else if (k === OK) { if (o.faz) o.faz(); else if (o.muda) o.muda(1); }
            else if (o.muda) o.muda(k === DIR ? 1 : -1);
            eu.foca();
        };
    }

    // ---- Busca ----
    function Busca() {
        var eu = this, texto = '', noTeclado = true, tecla = 0, r = 0, achados = [], cartazes = [], timer = null, cancela = [], pedido = 0;
        var LETRAS = 'abcdefghijklmnopqrstuvwxyz0123456789'.split(''), COL = 6, RCOL = 5;
        this.classe = 'sem-fundo';
        this.no = el('section', 'busca');
        var visor = el('div', 'digitado nome'), caixa = el('div', 'teclado'), lista = el('div', 'achados'), fita = el('div', 'trilho');
        por(this.no, visor, caixa, por(lista, fita));
        var teclas = LETRAS.map(function (c, k) { var n = el('div', 'letra', c); clique(n, function () { tecla = k; aperta(); }); por(caixa, n); return n; });
        ['Espaço', 'Apagar'].forEach(function (c, k) { var n = el('div', 'letra larga', c); clique(n, function () { tecla = 36 + k; aperta(); }); por(caixa, n); teclas.push(n); });

        this.entra = function () { mostraTexto(); if (!achados.length && !texto) sugere(); else foca(); };
        this.sai = function () { clearTimeout(timer); cancela.forEach(function (f) { f(); }); };
        function sugere() { usa(FILMES.slice(0, 5).concat(SERIES.slice(0, 5)).map(titulo)); }
        function mostraTexto() { visor.textContent = texto; por(visor, el('i')); }
        function escreve(t) {
            texto = t.slice(0, 40); mostraTexto(); clearTimeout(timer); cancela.forEach(function (f) { f(); }); cancela = [];
            var meu = ++pedido;
            if (!texto.trim()) { sugere(); return; }
            diz('Procurando');
            timer = setTimeout(function () { procura(texto.trim(), meu); }, 380);
        }
        function semAcento(s) { return s.normalize ? s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() : s.toLowerCase(); }
        function procura(q, meu) {
            var nossos = Object.keys(TITULOS).map(titulo).filter(function (t) { return semAcento(t.nome).indexOf(semAcento(q)) >= 0; });
            var partes = {}, faltam = 2, falhas = 0;
            ['movie', 'series'].forEach(function (tipo) {
                cancela.push(pedeJson(META + '/catalog/' + tipo + '/top/search=' + encodeURIComponent(q) + '.json', function (erro, j) {
                    if (meu !== pedido) return;
                    if (erro) falhas++;
                    partes[tipo] = ((j && j.metas) || []).map(function (m) { return titulo(m.id) || { id: m.id, tipo: tipo, nome: m.name, frase: '', ano: String(m.releaseInfo || '').slice(0, 4), min: 0, nota: '', capa: m.poster }; });
                    if (--faltam) return;
                    var tudo = nossos.slice(), a = partes.movie, b = partes.series;
                    for (var k = 0; k < Math.max(a.length, b.length); k++) { if (a[k]) tudo.push(a[k]); if (b[k]) tudo.push(b[k]); }
                    usa(tudo.filter(function (t, k) { return tudo.indexOf(t) === k; }).slice(0, 20), falhas === 2 && !tudo.length);
                }));
            });
        }
        function usa(l, caiu) {
            achados = l; r = 0; fita.textContent = ''; if (!l.length) noTeclado = true;
            cartazes = l.map(function (t, k) {
                var c = cartaz(t, 20 + (k % RCOL) * 212, 188, 282); c.style.top = 20 + Math.floor(k / RCOL) * 332 + 'px';
                clique(c, function () { noTeclado = false; r = k; foca(); abre(new Ficha(t)); });
                por(fita, c); return c;
            });
            foca();
            if (!l.length) diz(caiu ? 'Sem internet' : 'Nada com “' + texto.trim() + '”');
        }
        function foca() {
            teclas.forEach(function (n, k) { n.classList.toggle('foco', noTeclado && k === tecla); });
            var linha = Math.floor(r / RCOL);
            fita.style.transform = 'translateY(' + -Math.max(0, linha - 1) * 332 + 'px)';
            cartazes.forEach(function (c, k) { c.classList.toggle('foco', !noTeclado && k === r); if (Math.abs(Math.floor(k / RCOL) - linha) < 3) c.acende(); });
            if (!noTeclado) { var t = achados[r]; diz(t.nome + (t.ano ? ', ' + t.ano : '')); } else if (achados.length) diz('');
        }
        function aperta() { noTeclado = true; if (tecla < 36) escreve(texto + LETRAS[tecla]); else if (tecla === 36) escreve(texto + ' '); else escreve(texto.slice(0, -1)); foca(); if (texto.trim()) diz('Procurando'); }
        this.digita = function (c) { escreve(c === null ? texto.slice(0, -1) : texto + c.toLowerCase()); };
        this.temTexto = function () { return !!texto; };
        this.volta = function () { if (!noTeclado) { noTeclado = true; foca(); return true; } return false; };
        this.tecla = function (k) {
            if (noTeclado) {
                if (k === OK) { aperta(); return; }
                var larga = tecla >= 36, lin = larga ? 6 : Math.floor(tecla / COL), c = larga ? (tecla - 36) * 3 : tecla % COL;
                if (k === DIR) { if (larga ? tecla === 37 : c === COL - 1) { if (achados.length) { noTeclado = false; r = limita(Math.floor(r / RCOL) * RCOL, 0, achados.length - 1); } } else tecla++; }
                else if (k === ESQ) { if (larga ? tecla === 37 : c) tecla--; }
                else if (k === CIMA) { if (larga) tecla = 30 + c; else if (lin) tecla -= COL; }
                else if (!larga) tecla = lin === 5 ? 36 + (c > 2 ? 1 : 0) : tecla + COL;
            } else {
                if (k === OK) { abre(new Ficha(achados[r])); return; }
                if (k === ESQ) { if (r % RCOL) r--; else noTeclado = true; }
                else if (k === DIR) { if (r % RCOL < RCOL - 1 && r < achados.length - 1) r++; }
                else if (k === CIMA) { if (r >= RCOL) r -= RCOL; }
                else if (Math.floor(r / RCOL) < Math.floor((achados.length - 1) / RCOL)) r = Math.min(achados.length - 1, r + RCOL);
            }
            foca();
        };
    }

    // ---- Player ----
    var IDIOMAS = { pob: 'Português do Brasil', por: 'Português', eng: 'Inglês', spa: 'Espanhol' }, ORDEM = ['pob', 'por', 'eng', 'spa'];
    var TAMANHOS = [['Pequena', 42], ['Média', 54], ['Grande', 66], ['Enorme', 80]];
    function lerSrt(txt) {
        function ms(s) { var p = s.trim().replace(',', '.').split(':'); return Math.round(((+p[0]) * 3600 + (+p[1]) * 60 + parseFloat(p[2])) * 1000); }
        return txt.replace(/\r/g, '').split(/\n\n+/).map(function (b) {
            var l = b.split('\n'), k = l[0].indexOf('-->') >= 0 ? 0 : 1;
            if (!l[k] || l[k].indexOf('-->') < 0) return null;
            var t = l[k].split('-->');
            return { a: ms(t[0]), b: ms(t[1]), t: l.slice(k + 1).join('\n').replace(/<[^>]+>|\{[^}]+\}/g, '').trim() };
        }).filter(function (x) { return x && x.t && x.b > x.a; });
    }
    function umaCasa(x) { return String(x.toFixed(1)).replace('.', ','); }
    // A espera do filme: logotipo e uma pílula que enche no meio da tela. O número é o que já chegou.
    // Ninguém sabe quanto falta para o primeiro quadro, então o enchimento é estimado e só completa quando o filme começa.
    function Pilula(t, ep) {
        var eu = this, logo = logotipo('meio'), corpo = el('div', 'pilula'), cheia = el('div', 'cheia'), dentro = el('div', 'dentro'), claro = el('span'), escuroTx = el('span'), pe = el('div', 'fontes'), base = null, p = 0, timer = null;
        this.no = por(el('div', 'espera'), logo, ep && el('div', 'episodio-da-vez', 'T' + ep[0] + ' E' + ep[1]), por(corpo, claro, por(cheia, por(dentro, escuroTx))), pe);
        logo.usa(t);
        // Nasce como círculo e cresce na largura. Com transform a TV não recorta o canto redondo e o verde aparece quadrado.
        function enche(x) { p = x; cheia.style.opacity = x ? 1 : 0; cheia.style.width = Math.round(80 + 440 * x) + 'px'; }
        function escreve(x) { if (claro.textContent !== x) claro.textContent = escuroTx.textContent = x; }
        function aparece(classe) { clearTimeout(timer); eu.no.className = 'espera ' + (classe || 'visivel'); }
        this.zera = function (x) { base = null; if (x) escreve(x); pe.textContent = ''; aparece('visivel seca'); enche(0); };
        this.anda = function (bytes, precisa, x) {
            if (base === null) base = bytes;
            var mb = Math.max(0, bytes - base) / 1e6;
            if (eu.no.classList.contains('seca')) { eu.no.offsetWidth; eu.no.classList.remove('seca'); }
            if (mb >= .1) escreve('Carregando ' + umaCasa(mb) + ' MB');
            pe.textContent = x; enche(Math.max(p, .94 * (1 - Math.exp(-1.8 * mb / limita(precisa, 4, 30)))));
        };
        // No meio do filme, engasgo curto não mostra nada.
        this.volta = function () { clearTimeout(timer); base = null; pe.textContent = ''; escreve('Carregando'); eu.no.className = 'espera seca'; enche(0); timer = setTimeout(function () { aparece('visivel seca'); }, 600); };
        this.pronto = function () { clearTimeout(timer); if (!eu.no.classList.contains('visivel')) return; aparece('visivel fim'); enche(1); timer = setTimeout(eu.some, 260); };
        this.some = function () { clearTimeout(timer); eu.no.className = 'espera'; };
        this.nota = function (x) { if (pe.textContent !== x) pe.textContent = x; };
        this.erro = function (x) { pe.textContent = x; aparece('visivel erro'); };
    }
    // O carregamento acompanha o filme? am: {em, tem, folga} das últimas leituras; tem e precisa na mesma unidade (bytes, ou segundos de vídeo).
    // Só chama de lento com a folga caindo: com a memória cheia a TV para de baixar de propósito.
    function ritmoDe(am, precisa, e) {
        if (e.tudo) return { r: 'ok', p: 100 };
        var a = am[0], z = am[am.length - 1], s = a ? (z.em - a.em) / 1000 : 0;
        if (s < 9 || !precisa) return { r: e.antes, p: 0 };
        var p = Math.round((z.tem - a.tem) / s / precisa * 100), r = 'ok';
        if (e.parado) r = p >= 90 || z.folga >= 25 || (p < 5 && e.temGente) ? 'ok' : e.antes;
        else if (p < 90 && (e.carregando || (z.folga < 25 && z.folga < a.folga - 2))) r = 'lento';
        else if (e.antes === 'lento' && p < 100 && z.folga < 25) r = 'lento';
        return { r: r, p: Math.max(0, p) };
    }
    window.__ritmo = ritmoDe;
    // A internet está passando? Ping e conexão enganam: com a rede travada eles passam e nada baixa. Por isso mede 250 KB em 7 s.
    function olhaRede(cb) {
        pede('https://speed.cloudflare.com/__down?bytes=250000&t=' + Date.now(), function (e) {
            if (!e) cb(true); else if (e === 'demora') cb(false);
            else pede('https://raw.githubusercontent.com/raphaelnascimentocom/tv-stremio/app/package.json?t=' + Date.now(), function (x) { cb(!x); }, 7000);
        }, 7000);
    }
    // fixo: o link que ele escolheu. Esse a TV não troca por outro; sem escolha, ela tenta os seguintes.
    function Player(t, parte, ep, fixo) {
        var eu = this, qual = 0, listaIda = null, v = el('video'), nos = false, i = 1, painel = null, some = null, laco = null, recadoTimer = null, alvo = null, buscaTimer = null, seguidas = 0, ultima = 0;
        var lista = null, faixa = null, idioma = le('idioma', 'pob'), tamanho = le('tamanho', 1), atraso = 0, tentativas = 0, fechado = false, comecou = false, velocidade = 1;
        var links = [], base = null, vez = 0, vigia = null, carregando = false, parado = false, desde = 0, pos = 0, trocas = 0, erroEm = 0, salvo = 0, naTv = false, peloMac = false, numeros = null, leituras = [], ritmo = { r: '', p: 0 }, avisouLento = 0, medidor = null, semRede = false, travouEm = 0, redeTimer = null, dormindo = false;
        this.classe = 'no-player abrindo';
        this.no = el('section', 'player');
        var barra = el('div', 'barra'), linha = el('div', 'linha-tempo'), cheio = el('i'), tempo = el('div', 'tempo'), resta = el('div', 'falta'), fim = el('div', 'fim'), acoes = el('div', 'acoes'), legenda = el('div', 'legenda'), aviso = el('div', 'recado'), pilula = new Pilula(t, ep), espiada = null;
        v.setAttribute('playsinline', ''); v.preload = 'auto';
        por(barra, el('h2', '', t.nome + (ep ? ', T' + ep[0] + ' E' + ep[1] : '')), fim, por(linha, cheio), tempo, resta, acoes);
        por(this.no, v, barra, legenda, aviso, pilula.no);
        var bPausa = botaoIcone('pausa', 'Pausar'), pausado = false, bLeg = botaoIcone('balao', 'Legenda'), bLink = botaoIcone('links', 'Links'), bVel = botaoIcone('velocidade', 'Velocidade 1x'), bZero = botaoIcone('comeco', 'Do começo'), rotulo = el('div', 'nome-botao');
        var botoes = [bPausa, bLeg, bLink, bVel, bZero], faz = [pausa, abreLegenda, abreLinks, mudaVelocidade, function () { vaiPara(0); }];
        por(barra, rotulo);
        botoes.forEach(function (b, k) { clique(b, function () { i = k; nos = true; faz[k](); mostraBarra(); }); por(acoes, b); });
        this.no.addEventListener('click', function () { if (!painel) { pausa(); mostraBarra(); } });

        this.entra = function () {
            diz(''); fundo(t.id, true); legenda.style.fontSize = TAMANHOS[tamanho][1] + 'px';
            v.addEventListener('loadedmetadata', function () { if (parte) v.currentTime = parte * v.duration; if (links[qual] && guardaDuracao(links[qual], v.duration)) links = links.slice(); }); // lista nova: vai de novo ao celular
            v.addEventListener('playing', function () { var novo = !comecou; comecou = true; espera(false); revela(); if (novo && links[qual] && links[qual].mudo) recado('Este link fica sem som nesta TV'); });
            v.addEventListener('waiting', function () { if (!fechado && v.getAttribute('src')) espera(true); });
            v.addEventListener('canplay', function () { if (comecou) espera(false); });
            v.addEventListener('error', function () { if (!fechado && v.getAttribute('src')) quebrou(); });
            v.addEventListener('ended', function () { salva(); if (atual() === eu) volta(); });
            ['playing', 'pause', 'waiting', 'seeked', 'loadedmetadata', 'ratechange'].forEach(function (e) { v.addEventListener(e, avisa); });
            comeca(); laco = setInterval(pinta, 200); medidor = setInterval(mede, 4000); v.addEventListener('seeking', function () { leituras = []; }); buscaLegendas(); avisa(); ouve();
        };
        // O celular mostra isto na tela de controle. sessao separa este filme do anterior: toque velho não vale aqui.
        var sessao = Date.now().toString(36), idiomaAntes = idioma || 'pob';
        function avisa() {
            if (!fechado && !dormindo) relata({ s: sessao, id: t.id, tipo: t.tipo, nome: t.nome, ep: ep ? 'T' + ep[0] + ' E' + ep[1] : '', t: Math.round(alvo === null ? v.currentTime : alvo), d: Math.round(v.duration || 0), p: v.paused && !carregando, c: carregando || !comecou, x: parado && !semRede, l: !!idioma, i: idioma, is: lista && lista.map(function (l) { return l.c; }), v: velocidade, q: qual, r: ritmo.r, rp: ritmo.p,
                // A lista vai uma vez só; o painel guarda.
                ls: listaIda === links ? undefined : links.slice(0, LINKS_NA_TELA).map(function (l) { return [nomeLink(l), ladoLink(l), String(duracaoDe(l) || ''), codigoLink(l)]; }) }, function (l) { return function () { listaIda = l; }; }(links));
        }
        this.ordem = function (o) {
            if (o.s !== sessao || fechado || dormindo) return;
            // Trocar de link vale também quando nenhum abriu: é a saída dali.
            if (o.a === 'link') { var k = posicaoLink(links, o.v); if (k >= 0) { if (painel) fechaPainel(); trocaLink(k); } return; }
            if (parado) return;
            if (o.a === 'toca') { if (v.paused) roda(); } else if (o.a === 'pausa') v.pause();
            else if (o.a === 'pula') vaiPara((alvo === null ? v.currentTime : alvo) + o.v);
            else if (o.a === 'vai') vaiPara(o.v); else if (o.a === 'velocidade') usaVelocidade(o.v);
            else if (o.a === 'legenda') {
                if (typeof o.v === 'string' && o.v) usaIdioma(o.v);
                else if (o.v) { var tem = (lista || []).filter(function (l) { return l.c === idiomaAntes; })[0] || (lista || [])[0]; usaIdioma(tem ? tem.c : idiomaAntes); }
                else { usaIdioma(''); recado('Legenda desligada'); }
            }
            mostraBarra();
        };
        this.sai = function () { if (fechado) return; fechado = true; relata(null); salva(); pilula.some(); clearInterval(laco); clearInterval(medidor); clearInterval(vigia); clearTimeout(redeTimer); clearTimeout(espiada); clearTimeout(some); clearTimeout(buscaTimer); clearTimeout(recadoTimer); v.pause(); v.removeAttribute('src'); v.load(); solta(); };
        function solta() { soNoMac(null); soNoMotor(null); }
        // Ele foi para outro app. O filme aberto no fundo prendia o vídeo, a memória e a rede, e a TV inteira ficava lenta. Solta tudo e refaz na volta.
        this.esconde = function () {
            if (dormindo) return;
            salva(); v.pause(); if (parado && !semRede) return;
            if (v.duration && comecou) parte = v.currentTime / v.duration;
            dormindo = true; vez++; soltaRede(); clearInterval(vigia); clearTimeout(espiada); clearTimeout(buscaTimer); alvo = null; carregando = false; comecou = false;
            v.removeAttribute('src'); v.load(); solta(); relata(null);
        };
        this.acorda = function () { if (!dormindo || fechado) return; dormindo = false; if (links.length) carrega(); else comeca(); mostraBarra(); };
        function salva() { if (v.duration && comecou) { salvo = Date.now(); t.min = t.min || Math.round(v.duration / 60); salvaAndamento(t, v.currentTime / v.duration, ep, links[qual] && codigoLink(links[qual])); } }

        // Abre o melhor link. Se ele não anda, passa para o próximo sozinho.
        function comeca() {
            var minha = ++vez; soltaRede(); parado = false; trocas = 0; pilula.zera('Procurando links'); avisa();
            buscaLinks(t, ep, function (l, erro) {
                if (fechado || minha !== vez) return;
                links = l; qual = linkDeAntes(t, ep, l);
                if (fixo) { qual = posicaoLink(l, codigoLink(fixo)); if (qual < 0) { links = [fixo].concat(l); qual = 0; } }
                if (links.length) carrega(); else if (!erro) para('Nenhum link encontrado');
                else confereRede(comeca, function () { para('A busca de links não respondeu. OK tenta de novo'); });
            });
        }
        function para(x) { parado = true; carregando = false; clearInterval(vigia); pilula.erro(x); avisa(); }
        function soltaRede() { clearTimeout(redeTimer); semRede = false; }
        // Com a internet travada todo link falha: espera ela voltar e refaz, em vez de culpar o link.
        function confereRede(refaz, segue) {
            var minha = ++vez, tocava = comecou;
            olhaRede(function (boa) {
                if (fechado || minha !== vez) return;
                // O filme começou durante a medida: fica com ele.
                if (comecou && !tocava) { travouEm = 0; clearInterval(vigia); if (links[qual].hash) vigia = setInterval(function () { acompanha(links[qual], minha); }, 2000); return; }
                if (boa) { travouEm = 0; segue(); return; }
                v.removeAttribute('src'); v.load(); solta(); comecou = false; travouEm = travouEm || Date.now();
                // Depois de 20 minutos ninguém mais espera o filme começar sozinho.
                semRede = Date.now() - travouEm < 1200000;
                para(semRede ? 'Internet travada. O filme volta quando ela voltar' : 'Internet travada. OK tenta de novo');
                if (!semRede) { travouEm = 0; return; }
                (function espia() { redeTimer = setTimeout(function () { if (document.hidden) espia(); else confereRede(refaz, refaz); }, 12000); })();
            });
        }
        // A cena do filme fica na tela até o primeiro quadro.
        function revela() { document.body.className = 'sem-fundo no-player'; }
        function carrega() {
            var l = links[qual], minha = ++vez;
            soltaRede(); comecou = false; parado = false; desde = Date.now(); clearInterval(vigia); leituras = []; ritmo = { r: '', p: 0 }; avisa();
            pilula.zera(trocas || peloMac ? null : l.url ? 'Carregando' : 'Procurando fontes');
            if (l.url) { vai(l.url); solta(); return; }
            fonte(function (b, tv) {
                if (fechado || minha !== vez) return;
                if (!b) { para(INSTALADO ? 'A TV não abriu o filme e o Mac não respondeu' : 'O Mac não respondeu. Veja se ele está ligado'); return; }
                base = b; naTv = tv; numeros = null; vai(endereco(l, b)); soNoMac(tv ? null : l.hash); soNoMotor(tv ? l.hash : null);
                clearTimeout(espiada); espiada = setTimeout(function () { if (!fechado && minha === vez) acompanha(l, minha); }, 600);
                vigia = setInterval(function () { acompanha(l, minha); }, 2000);
            });
        }
        // Primeiro a TV; o Mac entra no mesmo link quando ela tentou e não conseguiu.
        function fonte(cb) {
            function doMac() { achaMac(function (b) { cb(b, false); }); }
            if (peloMac) doMac(); else achaMotor(function (b) { if (b) cb(b, true); else doMac(); });
        }
        function vai(u) { v.src = u; espera(true); roda(); }
        function adiante() { for (var k = 0; k < v.buffered.length; k++) if (v.buffered.start(k) <= v.currentTime + .5 && v.buffered.end(k) >= v.currentTime) return v.buffered.end(k); return v.currentTime; }
        // Com torrent conta os bytes que chegam; em link direto, quantos segundos de vídeo entram.
        function mede() {
            if (fechado || parado || !links[qual] || !v.getAttribute('src')) return;
            var l = links[qual], minha = vez;
            if (!l.hash || !l.gb || !base) { anota(adiante(), velocidade); return; }
            if (!carregando) pedeJson(base + '/' + l.hash + '/stats.json', function (erro, j) { if (!fechado && minha === vez && !erro && j) { numeros = j; contaBytes(j, l); } }, 3500);
        }
        function contaBytes(j, l) { var d = v.duration || t.min * 60; if (l.gb && d) anota(j.baixado || j.downloaded || 0, l.gb * 1e9 / d * velocidade); }
        function anota(tem, precisa) {
            var era = ritmo; leituras.push({ em: Date.now(), tem: tem, folga: adiante() - v.currentTime });
            while (leituras.length > 2 && Date.now() - leituras[0].em > 22000) leituras.shift();
            ritmo = ritmoDe(leituras, precisa, { antes: era.r, carregando: carregando, parado: v.paused && !carregando, temGente: !!(numeros && numeros.livres), tudo: v.duration && adiante() >= v.duration - 1 });
            if (carregando && !links[qual].hash) pilula.nota(ritmo.r === 'lento' ? 'Mais lento que o filme' : '');
            if (ritmo.r === 'lento' && era.r !== 'lento' && comecou && Date.now() - avisouLento > 180000) { avisouLento = Date.now(); recado('Carregamento lento, pode travar. Pause um pouco ou troque o link'); }
            if (ritmo.r === 'ok' && era.r === 'lento' && v.paused && comecou) recado('Pode tocar');
            if (ritmo.r !== era.r || Math.abs(ritmo.p - era.p) >= 20 && ritmo.r === 'lento') avisa();
        }
        function espera(sim) { if (sim === carregando) return; carregando = sim; if (parado) return; if (!sim) pilula.pronto(); else if (comecou) pilula.volta(); }
        function acompanha(l, minha) {
            if (!carregando) return;
            pedeJson(base + '/' + l.hash + '/stats.json', function (erro, j) {
                if (fechado || minha !== vez || !carregando || parado) return;
                var mb = j ? (j.downloadSpeed || 0) / 1e6 : 0, passou = Date.now() - desde;
                if (j) { numeros = j; contaBytes(j, l); }
                if (j) pilula.anda(j.baixado || j.downloaded || 0, l.gb && t.min ? l.gb * 1000 / t.min / 60 * 8 : 12, (j.peers || 0) + (j.peers === 1 ? ' fonte, ' : ' fontes, ') + umaCasa(mb) + ' MB/s' + (ritmo.r === 'lento' ? ', mais lento que o filme' : ritmo.r ? ', rápido o bastante' : ''));
                if (erro && passou > 20000 && !naTv) macVisto = 0;
                if (!comecou && passou > (fixo ? 2 : 1) * (mb > 0.1 ? naTv ? 60000 : 120000 : naTv ? 30000 : 40000)) proximo();
            }, 5000);
        }
        function proximo() { clearInterval(vigia); confereRede(carrega, seguinte); }
        function seguinte() {
            var minha = ++vez;
            // Ninguém enviando para a TV também não envia para o Mac: aí é o link que não presta.
            if (!naTv || peloMac || !numeros || !numeros.livres) { outro(); return; }
            testa(mac, 3000, function (ok) {
                if (fechado || minha !== vez) return;
                if (!ok) { outro(); return; }
                macVisto = Date.now(); peloMac = true; pilula.zera('Tentando pelo Mac'); carrega();
            });
        }
        function outro() {
            peloMac = false; naTv = false;
            if (fixo) { v.removeAttribute('src'); v.load(); solta(); para('Este link não abriu. OK tenta de novo'); return; }
            if (++trocas > 4 || qual + 1 >= links.length || links[qual + 1].mudo) { v.removeAttribute('src'); v.load(); solta(); para('Nenhum link abriu. OK tenta de novo'); return; }
            qual++; pilula.zera('Tentando outro link'); carrega();
        }
        function quebrou() {
            if (!comecou) { proximo(); return; }
            // Caiu no meio: reabre no mesmo ponto; se cair de novo logo, troca de link.
            var cedo = Date.now() - erroEm < 60000; erroEm = Date.now(); if (v.duration) parte = pos / v.duration;
            if (cedo) proximo(); else { macVisto = 0; carrega(); }
        }
        function roda() { var p = v.play(); if (p && p.catch) p.catch(function (e) { if (!fechado && v.paused && (v.readyState > 1 || e && e.name === 'NotAllowedError')) { espera(false); revela(); mostraBarra(); } }); }
        function pausa() { if (v.paused) roda(); else v.pause(); }
        function recado(x, fica) { clearTimeout(recadoTimer); aviso.textContent = x; if (x && !fica) recadoTimer = setTimeout(function () { aviso.textContent = ''; }, 3500); }
        function mudaVelocidade() { var V = [1, 1.25, 1.5, 0.75]; usaVelocidade(V[(V.indexOf(velocidade) + 1) % V.length]); }
        // Fora do normal, o número entra no lugar do ícone.
        function usaVelocidade(x) {
            var nome = String(x).replace('.', ',') + 'x';
            velocidade = x; v.playbackRate = x; bVel.setAttribute('aria-label', 'Velocidade ' + nome);
            bVel.textContent = ''; por(bVel, x === 1 ? icone('velocidade') : el('span', 'numero', nome));
        }

        // Junta os toques e pula uma vez só: com vídeo convertido, cada pulo custa segundos.
        function vaiPara(s) {
            if (!v.duration || parado) return;
            alvo = limita(s, 0, v.duration - 2); clearTimeout(buscaTimer);
            buscaTimer = setTimeout(function () { v.currentTime = alvo; alvo = null; }, 420);
            pinta();
        }
        function pula(d) {
            var agora = Date.now(); seguidas = agora - ultima < 450 ? seguidas + 1 : 0; ultima = agora;
            vaiPara((alvo === null ? v.currentTime : alvo) + d * (seguidas > 14 ? 60 : seguidas > 5 ? 30 : 10));
        }
        function mostraBarra() {
            barra.classList.add('visivel'); clearTimeout(some); foca(); pinta();
            some = setTimeout(function () { if (!v.paused && !painel) { nos = false; barra.classList.remove('visivel'); } }, nos ? 7000 : 3500);
        }
        function foca() { botoes.forEach(function (b, k) { b.classList.toggle('foco', nos && !painel && k === i); }); }
        function pinta() {
            var d = v.duration || 0, s = alvo === null ? v.currentTime : alvo, x = '';
            if (comecou && v.currentTime) pos = v.currentTime;
            if (comecou && !v.paused && Date.now() - salvo > 30000) salva();
            if (barra.classList.contains('visivel') && d) {
                cheio.style.transform = 'scaleX(' + s / d + ')'; tempo.textContent = relogio(s * 1000);
                resta.textContent = 'Faltam ' + relogio((d - s) * 1000); fim.textContent = (ritmo.r === 'lento' ? 'Carregamento lento. ' : '') + 'Termina às ' + hora(new Date(Date.now() + (d - s) * 1000 / velocidade));
                if (v.paused !== pausado) { pausado = v.paused; bPausa.textContent = ''; por(bPausa, icone(pausado ? 'toca' : 'pausa')); bPausa.setAttribute('aria-label', pausado ? 'Tocar' : 'Pausar'); }
                var nome = nos && !painel ? botoes[i].getAttribute('aria-label') : ''; if (rotulo.textContent !== nome) rotulo.textContent = nome;
            }
            if (faixa && alvo === null) { var m = v.currentTime * 1000 - atraso; for (var k = 0; k < faixa.length; k++) if (m >= faixa[k].a && m < faixa[k].b) { x = faixa[k].t; break; } }
            if (legenda.textContent !== x) legenda.textContent = x;
        }

        // Legenda: a lista e o arquivo repetem sozinhos quando a rede falha.
        function buscaLegendas() {
            pedeJson(LEGENDAS + '/subtitles/' + t.tipo + '/' + encodeURIComponent(idVideo(t, ep)) + '.json', function (erro, j) {
                if (fechado) return;
                if (erro || !j) { if (++tentativas < 8) setTimeout(function () { if (!fechado) buscaLegendas(); }, 2500); return; }
                lista = ORDEM.map(function (c) { return { c: c, url: (j.subtitles.filter(function (s) { return s.lang === c; })[0] || {}).url }; }).filter(function (x) { return x.url; });
                if (idioma) usaIdioma(idioma, true); else avisa();
                if (painel && painel.legenda) { fechaPainel(); abreLegenda(); }
            });
        }
        function usaIdioma(c, quieto) {
            idioma = c; if (c) idiomaAntes = c; if (!quieto) guarda('idioma', c); avisa();
            faixa = null; if (!c) return;
            var x = (lista || []).filter(function (l) { return l.c === c; })[0] || (quieto && lista && lista[0]);
            if (!x) return;
            idioma = x.c; var n = 0;
            if (!quieto) recado('Legenda: ' + IDIOMAS[x.c]);
            (function baixa() { pede(x.url, function (erro, txt) { if (fechado || idioma !== x.c) return; if (!erro) faixa = lerSrt(txt); else if (++n < 6) setTimeout(baixa, 2000); else recado('A legenda não carregou'); }); })();
        }
        function abreLegenda() {
            var o = (lista || []).map(function (l) { return { nome: IDIOMAS[l.c], escolhida: function () { return idioma === l.c; }, faz: function () { usaIdioma(l.c); fechaPainel(); } }; });
            if (!lista) o.push({ nome: 'Procurando legendas' });
            o.push({ nome: 'Desligada', escolhida: function () { return !idioma; }, faz: function () { usaIdioma(''); fechaPainel(); } });
            o.push({ nome: 'Tamanho', separa: true, lado: function () { return TAMANHOS[tamanho][0]; }, muda: function (d) { tamanho = limita(tamanho + d, 0, 3); guarda('tamanho', tamanho); legenda.style.fontSize = TAMANHOS[tamanho][1] + 'px'; } });
            o.push({ nome: 'Atraso', lado: function () { return String(atraso / 1000).replace('.', ',') + ' s'; }, muda: function (d) { atraso += d * 250; } });
            var k = 0; o.forEach(function (x, n) { if (x.escolhida && x.escolhida()) k = n; });
            painel = new Painel('Legenda', o, k); painel.legenda = true; por(eu.no, painel.no); painel.abre(); eu.no.classList.add('com-painel'); foca();
        }
        // Troca sem perder o ponto do filme. O mesmo link só recomeça se estava parado.
        function trocaLink(k) { if (k === qual && !parado) return; if (v.duration && pos) parte = pos / v.duration; qual = k; fixo = links[k]; trocas = 0; peloMac = false; carrega(); }
        function abreLinks() {
            if (!links.length) return;
            painel = painelDeLinks(links, qual, function (k) { fechaPainel(); trocaLink(k); });
            por(eu.no, painel.no); painel.abre(); eu.no.classList.add('com-painel'); foca();
        }
        function fechaPainel() { eu.no.classList.remove('com-painel'); painel.fecha(); painel = null; mostraBarra(); }

        this.volta = function () {
            if (painel) { fechaPainel(); return true; }
            if (nos || (barra.classList.contains('visivel') && !v.paused)) { nos = false; clearTimeout(some); if (v.paused) foca(); else barra.classList.remove('visivel'); return true; }
            return false;
        };
        this.tecla = function (k) {
            if (painel) { painel.tecla(k); return; }
            if (parado && k === OK && !nos) { cacheLinks[idVideo(t, ep)] = null; comeca(); return; }
            if (k === BAIXO || (k === CIMA && !nos)) { if (!nos) i = 1; nos = true; }
            else if (k === CIMA) nos = false;
            else if (k === OK) { if (nos) faz[i](); else pausa(); }
            else if (nos) i = limita(i + (k === DIR ? 1 : -1), 0, botoes.length - 1);
            else pula(k === DIR ? 1 : -1);
            mostraBarra();
        };
        this.midia = function (k) {
            if (k === 10252 || k === 179 || k === 32) pausa(); else if (k === 415) roda(); else if (k === 19) v.pause();
            else if (k === 417) pula(1); else if (k === 412) pula(-1); else if (k === 413) { volta(); return; }
            mostraBarra();
        };
    }

    // ---- Celular: ele escolhe o filme no Painel RN e a TV abre ----
    // A TV pergunta de tempos em tempos e recebe só o filme. A chave nasce aqui, com um código de 6 números.
    // Com filme na tela ela deixa a pergunta aberta (espera), e o toque do celular chega em cerca de 1 segundo.
    var PAINEL = window.__painel || 'https://painel.raphaelnascimento.com/api/tv/', chaveTv = le('painel', null), ouvindo = 0, perguntando = '', noAr = null, telaIda = 0, telaTimer = 0;
    function falaPainel(rota, corpo, cb, ms) {
        var x = new XMLHttpRequest(), fim = false;
        function volta(j) { if (!fim) { fim = true; cb(x.status, j); } }
        x.open('POST', PAINEL + rota, true); x.timeout = ms || 10000;
        x.onload = function () { var j = null; try { j = JSON.parse(x.responseText); } catch (e) {} volta(j); };
        x.onerror = x.ontimeout = function () { volta(null); };
        x.send(JSON.stringify(corpo));
    }
    function tocando() { var a = atual(); return a && a.ordem ? a : null; }
    function ouve() {
        clearTimeout(ouvindo); if (!chaveTv || perguntando === chaveTv) return;
        if (document.hidden) { ouvindo = setTimeout(ouve, 4000); return; }
        var minha = perguntando = chaveTv, ini = Date.now(), aberta = !!tocando();
        falaPainel('ouve', aberta ? { chave: minha, espera: true } : { chave: minha }, function (status, j) {
            if (perguntando === minha) perguntando = '';
            if (minha !== chaveTv) return;
            if (status === 401) { chaveTv = null; guarda('painel', null); return; }
            if (j && j.pedido) abrePedido(j.pedido); else if (j && j.ordens && tocando()) j.ordens.forEach(tocando().ordem);
            // Pergunta aberta que voltou cedo e vazia não vira enxurrada. Sem rede, espera mais.
            var cheia = j && (j.pedido || j.ordens);
            clearTimeout(ouvindo); ouvindo = setTimeout(ouve, status !== 200 ? 15000 : tocando() && (cheia || (aberta && Date.now() - ini > 5000)) ? 100 : 4000);
        }, 25000);
    }
    // A temperatura vem do painel, que já sabe a cidade. Sem celular ligado, fica só a lua.
    var climaTimer = 0;
    function pedeClima() {
        clearTimeout(climaTimer); if (!chaveTv) return;
        falaPainel('clima', { chave: chaveTv }, function (status, j) {
            var veio = status === 200 && j && typeof j.graus === 'number', n = $('.ceu');
            if (veio) { clima = { graus: j.graus, em: Date.now() }; guarda('clima', clima); if (n) n.parentNode.replaceChild(ceu(), n); }
            clearTimeout(climaTimer); climaTimer = setTimeout(pedeClima, veio ? 1800000 : 60000);
        });
    }
    // Conta ao celular o que está na tela. Junta notícias seguidas: no máximo uma a cada 1,2 s.
    function relata(x, chegou) {
        if (!chaveTv) return;
        noAr = x; clearTimeout(telaTimer);
        telaTimer = setTimeout(function () { telaIda = Date.now(); if (chaveTv) falaPainel('tela', { chave: chaveTv, tocando: noAr }, function (status) { if (status === 200 && chegou) chegou(); }); }, Math.max(200, 1200 - (Date.now() - telaIda)));
    }
    function abrePedido(p) {
        if (!/^tt\d+$/.test(p.id)) return;
        var t = titulo(p.id) || (TITULOS[p.id] = { id: p.id, tipo: p.tipo === 'series' ? 'series' : 'movie', nome: p.nome, frase: '', ano: p.ano || '', min: 0, nota: '', capa: arte('poster/small', p.id) });
        if (pilha.length > 1) { if (atual().sai) atual().sai(); pilha.length = 1; }
        var f = new Ficha(t); pilha.push(f); mostra(f);
        if (t.tipo === 'movie') f.toca();
    }
    function Celular() {
        var eu = this, vivo = false, chave = '', pergunta = null, troca = null;
        this.classe = 'sem-fundo'; this.no = el('section', 'conta');
        function para() { clearInterval(pergunta); clearTimeout(troca); }
        this.entra = function () { vivo = true; diz(''); if (chaveTv) escolha(eu, 'Celular ligado', '', 'Desligar o celular', desliga); else pede(); };
        function desliga() { falaPainel('sair', { chave: chaveTv }, function () {}); chaveTv = null; guarda('painel', null); clearTimeout(ouvindo); volta(); }
        this.sai = function () { vivo = false; para(); };
        function pede() {
            para();
            falaPainel('codigo', {}, function (status, j) {
                if (!vivo) return;
                if (!j || !j.codigo) { diz('Sem internet'); troca = setTimeout(pede, 5000); return; }
                diz(''); chave = j.chave; eu.no.textContent = '';
                por(eu.no, el('h1', '', 'Ligar o celular'), el('p', '', 'No Painel RN, abra o Pessoal e toque no ícone de TV'), el('div', 'codigo nome', j.codigo.slice(0, 3) + ' ' + j.codigo.slice(3)));
                pergunta = setInterval(espia, 3000); troca = setTimeout(pede, 540000);
            });
        }
        function espia() {
            falaPainel('ouve', { chave: chave }, function (status, j) {
                if (!vivo || !j || !j.ligada || chaveTv === chave) return;
                para(); chaveTv = chave; guarda('painel', chave); clearTimeout(ouvindo); ouvindo = setTimeout(ouve, 1500); pedeClima();
                if (j.pedido) { abrePedido(j.pedido); return; }
                eu.no.textContent = ''; por(eu.no, el('h1', '', 'Celular ligado'));
                troca = setTimeout(function () { if (vivo) volta(); }, 2500);
            });
        }
        this.tecla = function (k) { if (eu.escolhe) eu.escolhe(k); };
    }
    // Tela com Voltar já em foco: OK apertado sem querer não desliga nada.
    function escolha(tela, nome, frase, acao, faz) {
        var i = 0, caixa = el('div', 'acoes'), botoes = [['Voltar', volta], [acao, faz]].map(function (x) { var b = el('div', 'botao', x[0]); b.faz = x[1]; clique(b, x[1]); por(caixa, b); return b; });
        function foca() { botoes.forEach(function (b, k) { b.classList.toggle('foco', k === i); }); }
        tela.no.textContent = ''; por(tela.no, el('h1', '', nome), frase && el('p', '', frase), caixa); foca();
        tela.escolhe = function (k) { if (k === OK) { botoes[i].faz(); return; } if (k === DIR) i = 1; else if (k === ESQ) i = 0; foca(); };
    }

    // ---- Conta: entra pelo celular, com o QR code ou o código ----
    function Conta() {
        var eu = this, vivo = false, codigo = '', pergunta = null, troca = null;
        this.classe = 'sem-fundo'; this.no = el('section', 'conta');
        this.entra = function () { vivo = true; diz(''); if (conta) escolha(eu, 'Conta', conta.itens.length + ' títulos e ' + conta.addons.length + (conta.addons.length === 1 ? ' addon' : ' addons') + ' de vídeo', 'Sair da conta', function () { saiDaConta(); volta(); }); else pedeCodigo(); };
        this.sai = function () { vivo = false; clearInterval(pergunta); clearTimeout(troca); };
        function pedeCodigo() {
            clearInterval(pergunta); clearTimeout(troca);
            pedeJson(CODIGO + 'create?type=Create', function (erro, j) {
                if (!vivo) return;
                var r = j && (j.result || j);
                if (erro || !r || !r.code) { diz('Sem internet'); troca = setTimeout(pedeCodigo, 5000); return; }
                diz(''); codigo = r.code; eu.no.textContent = '';
                var qr = el('img', 'qr'); qr.alt = ''; qr.width = qr.height = 440; qr.onerror = function () { if (qr.parentNode) eu.no.removeChild(qr); };
                por(eu.no, el('h1', '', 'Entrar no Stremio'), el('p', '', 'Aponte a câmera do celular ou abra link.stremio.com'), el('div', 'codigo nome', codigo), r.qrcode && qr); if (r.qrcode) qr.src = r.qrcode;
                pergunta = setInterval(espia, 3000); troca = setTimeout(pedeCodigo, 240000);
            }, 15000);
        }
        function espia() {
            pedeJson(CODIGO + 'read?type=Read&code=' + encodeURIComponent(codigo), function (erro, j) {
                var r = j && j.result, chave = r && (r.authKey || (r.user && r.user.authKey));
                if (!vivo || !chave) return;
                clearInterval(pergunta); clearTimeout(troca); entraNela(chave, 0);
            }, 10000);
        }
        function entraNela(chave, n) {
            diz('Carregando sua biblioteca');
            atualizaConta(chave, function (erro) {
                if (!vivo) return;
                if (!erro) { cacheLinks = {}; volta(); return; }
                if (n < 4 && erro !== 'sessao') setTimeout(function () { if (vivo) entraNela(chave, n + 1); }, 2500); else pedeCodigo();
            });
        }
        this.tecla = function (k) { if (eu.escolhe) eu.escolhe(k); };
    }

    // ---- Abertura ----
    // A pílula do painel acende do escuro junto com o som e pousa no botão do menu. Qualquer tecla pula.
    // O arranque é a hora mais pesada nesta TV. Por isso ela espera a cena, o som e quadros no ritmo antes de começar,
    // acaba quando a pílula pousa (nunca pelo relógio) e o resto do arranque, com a cena de 1920 px, só vem depois dela.
    var fimDaAbertura = null, aposAbertura = [], ESPERA_ABERTURA = 3500;
    function depoisDaAbertura(f) { if (fimDaAbertura) aposAbertura.push(f); else f(); }
    function somDaAbertura(cb) {
        var C = window.AudioContext || window.webkitAudioContext, ctx, b, a, i;
        if (!C || typeof SOM_ABERTURA === 'undefined') { cb(null); return; }
        try {
            ctx = new C(); if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
            b = atob(SOM_ABERTURA); a = new Uint8Array(b.length); for (i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
            ctx.decodeAudioData(a.buffer, function (x) { cb({ ctx: ctx, dados: x }); }, function () { cb(null); });
        } catch (e) { cb(null); }
    }
    function abertura() {
        if (window.__semAbertura || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
        var no = el('div', 'abertura'), volume = null, som, foi = false, acabou = false, prazo, nasceu = Date.now(), ult = 0, bons = 0, medida = { espera: 0, som: 0, quadros: 0, pior: 0, lentos: 0, fim: 'relogio' };
        por(no, el('div', 'escuro'), el('div', 'luz'), el('div', 'disco'), por(el('div', 'pil'), el('i'))); por(palco, no); palco.classList.add('abrindo-app');
        function fim() {
            if (acabou) return; acabou = true; clearTimeout(prazo); fimDaAbertura = null;
            document.removeEventListener('keydown', tecla, true); palco.classList.remove('abrindo-app'); palco.removeChild(no);
            aposAbertura.splice(0).forEach(function (f) { f(); });
            // Medida para o Mac de casa, enquanto a abertura está em teste na TV (escuta.py na porta 8765). Sem ninguém ouvindo, nada acontece.
            medida.durou = Date.now() - nasceu - medida.espera; new Image().src = 'http://' + mac + ':8765/?m=' + encodeURIComponent('abertura ' + JSON.stringify(medida));
        }
        function conta60(t) { if (acabou) return; if (ult) { var d = Math.round(t - ult); medida.quadros++; if (d > medida.pior) medida.pior = d; if (d > 50) medida.lentos++; } ult = t; requestAnimationFrame(conta60); }
        function pula() {
            if (acabou || no.classList.contains('some')) return;
            if (volume) { volume.gain.setValueAtTime(1, volume.context.currentTime); volume.gain.linearRampToValueAtTime(0, volume.context.currentTime + .2); }
            medida.fim = 'pulou'; foi = true; no.classList.add('some'); clearTimeout(prazo); prazo = setTimeout(fim, 180);
        }
        function tecla(e) { e.preventDefault(); e.stopImmediatePropagation(); pula(); }
        // O som está pronto quando já foi aberto e a saída de áudio da TV começou a andar. As imagens vêm da internet: por elas, só 1,5 s.
        function tudoPronto() {
            return bons >= 10 && som !== undefined && (!som || som.ctx.currentTime > 0) && (Date.now() - nasceu > 1500 || fundoPequeno === fundoId &&
                [].every.call(palco.querySelectorAll('img'), function (i) { return !i.getAttribute('src') || i.complete; }));
        }
        function espera(t) {
            if (foi) return;
            bons = ult && t - ult < 40 ? bons + 1 : 0; ult = t;
            if (tudoPronto() || Date.now() - nasceu > ESPERA_ABERTURA) comeca(); else requestAnimationFrame(espera);
        }
        function comeca() {
            if (foi || acabou) return; foi = true; clearTimeout(prazo);
            if (som) try {
                var n = som.ctx.createBufferSource(); volume = som.ctx.createGain(); n.buffer = som.dados; n.connect(volume); volume.connect(som.ctx.destination);
                n.onended = function () { som.ctx.close(); }; n.start(0);
            } catch (e) { volume = null; }
            medida.espera = Date.now() - nasceu; medida.som = volume ? 1 : 0; medida.pronto = [bons, som === undefined ? 'sem' : som ? +som.ctx.currentTime.toFixed(2) : 'erro', fundoPequeno === fundoId ? 1 : 0];
            no.classList.add('vai'); prazo = setTimeout(fim, 8000); ult = 0; requestAnimationFrame(conta60);
        }
        no.addEventListener('animationend', function (e) { if (e.animationName === 'ab-voa') { medida.fim = 'pousou'; fim(); } });
        fimDaAbertura = pula; document.addEventListener('keydown', tecla, true);
        somDaAbertura(function (s) { som = s; }); requestAnimationFrame(espera); prazo = setTimeout(comeca, ESPERA_ABERTURA + 500);
    }

    // ---- Controle ----
    var mexeu = false, MIDIA = [10252, 179, 415, 19, 417, 412, 413];
    document.addEventListener('keydown', function (e) {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        mexeu = true;
        var k = e.keyCode, t = atual(), letra = e.key && e.key.length === 1 ? e.key : '';
        if (t.digita && (k === 8 ? t.temTexto() : /^[a-z0-9 ]$/i.test(letra))) { t.digita(k === 8 ? null : letra); e.preventDefault(); return; }
        if (t.midia && (MIDIA.indexOf(k) >= 0 || k === 32)) { t.midia(k); e.preventDefault(); return; }
        if (k === OK || (k >= 37 && k <= 40)) { e.preventDefault(); if (k === OK && e.repeat) return; t.tecla(k); }
        else if (VOLTAR.indexOf(k) >= 0) { e.preventDefault(); if (!(t.volta && t.volta())) volta(); }
    });
    // App instalado: o TizenBrew não está ali para registrar as teclas de mídia nem para segurar o app aberto.
    if (window.tizen && window.tizen.tvinputdevice) ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaRewind', 'MediaFastForward'].forEach(function (n) { try { window.tizen.tvinputdevice.registerKey(n); } catch (e) {} });
    document.addEventListener('visibilitychange', function () { var t = atual(); if (!t) return; if (document.hidden) { if (t.esconde) t.esconde(); } else if (t.acorda) t.acorda(); });
    window.addEventListener('beforeunload', function () { var t = atual(); if (t && t.sai) t.sai(); });

    monta();
    var inicio = new Inicio(); abre(inicio); abertura();
    if (conta) depoisDaAbertura(function () { if (conta) atualizaConta(conta.chave, function (erro) {
        if (erro === 'sessao') saiDaConta();
        if ((!erro || erro === 'sessao') && atual() === inicio && !mexeu) inicio.entra();
    }); });
    if (INSTALADO) setTimeout(atualizaMotor, 20000);
    depoisDaAbertura(function () { setTimeout(ouve, 3000); setTimeout(pedeClima, 1500); });
    window.__tvok = true;
})();
