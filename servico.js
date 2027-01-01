// Motor de torrent para o Node da TV (v4, por isso só ES5 e `new Buffer`): junta os pedaços na memória,
// confere cada um e entrega o vídeo por http em 127.0.0.1, no mesmo formato do servidor do Stremio no Mac.
//   /<hash>/<arquivo>?tr=<tracker>&f=<nome>   vídeo, com Range      /<hash>/stats.json   /stats.json
ligaMotor.versao = 3;
function ligaMotor(op) {
    'use strict';
    var net = require('net'), dgram = require('dgram'), http = require('http'), https = require('https'), crypto = require('crypto'), url = require('url'), os = require('os'), dns = require('dns');
    var MB = 1048576, BLOCO = 16384, LIMITE = (op.memoria || 48) * MB, MAX_GENTE = op.gente || 40;
    var TRACKERS = op.trackers || ['udp://tracker.opentrackr.org:1337/announce', 'udp://open.demonii.com:1337/announce', 'udp://open.stealth.si:80/announce', 'udp://exodus.desync.com:6969/announce', 'udp://tracker.torrent.eu.org:451/announce'];
    var ENTRADAS = op.dht || [['router.bittorrent.com', 6881], ['dht.transmissionbt.com', 6881], ['router.utorrent.com', 6881], ['dht.libtorrent.org', 25401]];
    var EU = Buffer.concat([new Buffer('-CS0100-'), crypto.randomBytes(12)]), NO = crypto.randomBytes(20), torrents = {}, desligado = false;
    function agora() { return Date.now(); }
    function sha1(b) { return crypto.createHash('sha1').update(b).digest(); }
    function igual(a, b) { if (a.length !== b.length) return false; for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }
    function u32(n) { var b = new Buffer(4); b.writeUInt32BE(n >>> 0, 0); return b; }

    // ---- bencode ----
    function abre(b) {
        var p = 0;
        function v(fundo) {
            if (fundo > 12 || p >= b.length) throw new Error('bencode');
            var c = b[p], q, n, x;
            if (c === 105) { q = p + 1; while (b[q] !== 101) if (++q - p > 24) throw new Error('bencode'); n = parseInt(b.toString('ascii', p + 1, q), 10); p = q + 1; return n; }
            if (c === 108) { p++; x = []; while (b[p] !== 101) x.push(v(fundo + 1)); p++; return x; }
            if (c === 100) { p++; x = Object.create(null); while (b[p] !== 101) { q = v(fundo + 1); if (!Buffer.isBuffer(q)) throw new Error('bencode'); x[q.toString('binary')] = v(fundo + 1); } p++; return x; }
            if (!(c >= 48 && c <= 57)) throw new Error('bencode');
            q = p; while (b[q] !== 58) if (++q - p > 10) throw new Error('bencode');
            n = parseInt(b.toString('ascii', p, q), 10); if (q + 1 + n > b.length) throw new Error('bencode');
            x = b.slice(q + 1, q + 1 + n); p = q + 1 + n; return x;
        }
        var r = v(0); abre.fim = p; return r;
    }
    function fecha(x) {
        if (typeof x === 'number') return new Buffer('i' + x + 'e');
        if (typeof x === 'string') x = new Buffer(x);
        if (Buffer.isBuffer(x)) return Buffer.concat([new Buffer(x.length + ':'), x]);
        if (Array.isArray(x)) return Buffer.concat([new Buffer('l')].concat(x.map(fecha), [new Buffer('e')]));
        var l = [new Buffer('d')]; Object.keys(x).sort().forEach(function (k) { l.push(fecha(k), fecha(x[k])); }); l.push(new Buffer('e')); return Buffer.concat(l);
    }
    function enderecos(b, passo) {
        var l = []; if (!Buffer.isBuffer(b)) return l;
        for (var i = 0; i + passo <= b.length; i += passo) { var o = i + passo - 6, porta = b.readUInt16BE(o + 4); if (porta) l.push([b[o] + '.' + b[o + 1] + '.' + b[o + 2] + '.' + b[o + 3], porta, passo === 26 ? b.slice(i, i + 20) : null]); }
        return l;
    }

    // ---- UDP: trackers e DHT na mesma porta ----
    var udp = dgram.createSocket('udp4'), esperas = {}, nomes = {}, nosBons = [];
    udp.on('error', function () {});
    udp.on('message', function (m, de) {
        try {
            var k, e;
            if (m[0] === 100) { var d = abre(m); if (!d.t) return; k = 'd' + d.t.toString('hex'); e = esperas[k]; if (e) { delete esperas[k]; e(d, de); } }
            else if (m.length >= 8) { k = 't' + m.readUInt32BE(4); e = esperas[k]; if (e) { delete esperas[k]; e(m, de); } }
        } catch (x) {}
    });
    udp.bind(0);
    function manda(b, porta, ip) { if (desligado) return; try { udp.send(b, 0, b.length, porta, ip, function () {}); } catch (e) {} }
    function acha(nome, cb) {
        if (net.isIP(nome)) { cb(nome); return; }
        var c = nomes[nome]; if (c && c.ip) { cb(c.ip); return; } if (c && c.fila) { c.fila.push(cb); return; }
        c = nomes[nome] = { fila: [cb] };
        dns.lookup(nome, 4, function (erro, ip) { var f = c.fila; c.fila = null; if (erro) delete nomes[nome]; else c.ip = ip; f.forEach(function (g) { if (!erro) g(ip); }); });
    }
    function pergunta(chave, b, porta, ip, prazo, cb) { esperas[chave] = cb; manda(b, porta, ip); setTimeout(function () { if (esperas[chave] === cb) { delete esperas[chave]; cb(null); } }, prazo); }
    function anunciaUdp(t, u, cb) {
        var tentativa = 0;
        acha(u.hostname, function (ip) {
            (function liga() {
                if (t.morto || ++tentativa > 3) return;
                var tx = crypto.randomBytes(4).readUInt32BE(0), b = Buffer.concat([new Buffer([0, 0, 4, 0x17, 0x27, 0x10, 0x19, 0x80]), u32(0), u32(tx)]);
                pergunta('t' + tx, b, +u.port || 80, ip, 3000 * tentativa, function (r) {
                    if (!r || r.length < 16 || r.readUInt32BE(0) !== 0) { liga(); return; }
                    var tx2 = crypto.randomBytes(4).readUInt32BE(0);
                    pergunta('t' + tx2, Buffer.concat([r.slice(8, 16), u32(1), u32(tx2), t.hashB, EU, u32(0), u32(0), u32(0), u32(t.total || 1e9), u32(0), u32(0), u32(2), u32(0), NO.slice(0, 4), u32(100), new Buffer([0x1a, 0xe1])]), +u.port || 80, ip, 6000, function (q) {
                        if (!q || q.length < 20 || q.readUInt32BE(0) !== 1) { liga(); return; } cb(enderecos(q.slice(20), 6));
                    });
                });
            })();
        });
    }
    function pct(b) { var s = ''; for (var i = 0; i < b.length; i++) s += '%' + (b[i] < 16 ? '0' : '') + b[i].toString(16); return s; }
    function anunciaHttp(t, u, cb) {
        var q = (u.protocol === 'https:' ? https : http).get({ hostname: u.hostname, port: u.port, path: (u.path || '/') + (u.search ? '&' : '?') + 'info_hash=' + pct(t.hashB) + '&peer_id=' + pct(EU) + '&port=6881&uploaded=0&downloaded=0&left=' + (t.total || 1e9) + '&compact=1&numwant=100&event=started' }, function (r) {
            var l = [], n = 0; r.on('data', function (d) { n += d.length; if (n > MB) r.destroy(); else l.push(d); });
            r.on('end', function () { try { cb(enderecos(abre(Buffer.concat(l)).peers, 6)); } catch (e) {} });
        });
        q.setTimeout(10000, function () { q.abort(); }); q.on('error', function () {});
    }
    // DHT: procura quem tem o arquivo andando pelos nós cada vez mais perto do hash. Só pergunta, não guarda nada de ninguém (ro).
    function procuraDht(t, cb) {
        var vistos = {}, fila = [], voando = 0, feitos = 0;
        function dist(id) { var s = ''; for (var i = 0; i < 6; i++) { var x = id[i] ^ t.hashB[i]; s += (x < 16 ? '0' : '') + x.toString(16); } return s; }
        function poe(n) { var k = n[0] + ':' + n[1]; if (vistos[k]) return; vistos[k] = 1; fila.push({ ip: n[0], porta: n[1], d: n[2] ? dist(n[2]) : 'zz', id: n[2] }); }
        function anda() {
            if (t.morto || desligado) return;
            fila.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
            while (voando < 12 && fila.length && feitos < 260) um(fila.shift());
        }
        function um(n) {
            voando++; feitos++; var tx = crypto.randomBytes(4);
            pergunta('d' + tx.toString('hex'), fecha({ t: tx, y: 'q', q: 'get_peers', ro: 1, a: { id: NO, info_hash: t.hashB } }), n.porta, n.ip, 1800, function (r) {
                voando--;
                if (r && r.r) {
                    if (n.id) { nosBons.push([n.ip, n.porta, n.id]); if (nosBons.length > 200) nosBons.shift(); }
                    if (Array.isArray(r.r.values)) { var l = []; r.r.values.forEach(function (v) { if (Buffer.isBuffer(v) && v.length === 6) l = l.concat(enderecos(v, 6)); }); cb(l); }
                    enderecos(r.r.nodes, 26).forEach(poe);
                }
                anda();
            });
        }
        nosBons.forEach(poe); anda();
        ENTRADAS.forEach(function (e) { acha(e[0], function (ip) { poe([ip, e[1], null]); anda(); }); });
    }

    // ---- Uma pessoa do outro lado ----
    function Pessoa(t, ip, porta, prazo) {
        var eu = this, s = net.connect(porta, ip), partes = [], tem = 0, precisa = 68, apertou = false;
        eu.t = t; eu.nome = ip + ':' + porta; eu.folego = 4; eu.melhor = 0; eu.preso = true; eu.pedidos = {}; eu.npedidos = 0; eu.vel = 0; eu.baixou = 0; eu.janela = 0; eu.quando = agora(); eu.desde = agora(); eu.ultimo = 0; eu.mapa = null; eu.metaId = 0; eu.livre = false; eu.vivo = false; eu.fim = false; eu.s = s;
        s.setNoDelay(true);
        var relogio = setTimeout(function () { eu.sai(); }, prazo);
        eu.sai = function () { if (eu.fim) return; eu.fim = true; clearTimeout(relogio); s.destroy(); t.saiu(eu); };
        var saida = [];
        function despacha() { var l = saida; saida = []; if (!eu.fim) s.write(l.length === 1 ? l[0] : Buffer.concat(l)); }
        // Tudo o que se diz a uma pessoa na mesma volta sai num envio só: na TV, cada envio custa caro.
        eu.crua = function (b) { if (eu.fim) return; if (saida.push(b) === 1) process.nextTick(despacha); };
        eu.diz = function (id, corpo) { var n = corpo ? corpo.length : 0, b = new Buffer(5 + n); b.writeUInt32BE(1 + n, 0); b[4] = id; if (n) corpo.copy(b, 5); eu.crua(b); };
        function pedido(id, i, ini, tam) { var b = new Buffer(17); b.writeUInt32BE(13, 0); b[4] = id; b.writeUInt32BE(i, 5); b.writeUInt32BE(ini, 9); b.writeUInt32BE(tam, 13); eu.crua(b); }
        eu.pede = function (i, b, tam) { if (!eu.npedidos) eu.pediu = agora(); eu.pedidos[i + ':' + b] = agora(); eu.npedidos++; pedido(6, i, b * BLOCO, tam); };
        eu.larga = function (i, b, avisa, tam) { var k = i + ':' + b; if (!eu.pedidos[k]) return; delete eu.pedidos[k]; eu.npedidos--; if (avisa) pedido(8, i, b * BLOCO, tam); };
        eu.temPedaco = function (i) { return !!eu.mapa && (eu.mapa[i >> 3] & (128 >> (i & 7))) !== 0; };
        s.on('connect', function () { var r = new Buffer(8); r.fill(0); r[5] = 0x10; s.write(Buffer.concat([new Buffer([19]), new Buffer('BitTorrent protocol'), r, t.hashB, EU])); });
        s.on('error', function () { eu.sai(); }); s.on('close', function () { eu.sai(); });
        s.on('data', function (d) {
            partes.push(d); tem += d.length; if (tem < precisa) return;
            var b = partes.length === 1 ? d : Buffer.concat(partes, tem), p = 0, n;
            if (!apertou) {
                if (b[0] !== 19 || !igual(b.slice(28, 48), t.hashB) || igual(b.slice(48, 68), EU)) { eu.sai(); return; }
                apertou = eu.vivo = true; clearTimeout(relogio); p = 68; precisa = 4; t.chegou(eu);
                if (b[25] & 0x10) eu.diz(20, Buffer.concat([new Buffer([0]), fecha({ m: { ut_metadata: 1, ut_pex: 2 }, reqq: 250 })]));
                eu.diz(2);
            }
            while (!eu.fim && b.length - p >= 4) {
                n = b.readUInt32BE(p); if (n > 2 * MB) { eu.sai(); return; }
                if (b.length - p < 4 + n) { precisa = 4 + n; break; }
                if (n) { try { mensagem(b[p + 4], b.slice(p + 5, p + 4 + n)); } catch (e) { eu.sai(); return; } } p += 4 + n; precisa = 4;
            }
            tem = b.length - p; partes = tem ? [b.slice(p)] : [];
        });
        function mensagem(id, c) {
            eu.ouvi = agora();
            if (id === 7) t.bloco(eu, c.readUInt32BE(0), c.readUInt32BE(4), c.slice(8));
            else if (id === 0) { eu.preso = true; t.devolve(eu); }
            else if (id === 1) { eu.preso = false; eu.solto = agora(); t.serve(eu); }
            else if (id === 2) t.quer(eu);
            else if (id === 4) { if (!eu.mapa) { if (!t.info) { (eu.cedo = eu.cedo || []).push(c.readUInt32BE(0)); return; } eu.mapa = new Buffer(Math.ceil(t.n / 8)); eu.mapa.fill(0); } var i = c.readUInt32BE(0); if (i >> 3 < eu.mapa.length) eu.mapa[i >> 3] |= 128 >> (i & 7); t.serve(eu); }
            else if (id === 5) { eu.mapa = new Buffer(c.length); c.copy(eu.mapa); t.serve(eu); }
            else if (id === 6) t.envia(eu, c.readUInt32BE(0), c.readUInt32BE(4), c.readUInt32BE(8));
            else if (id === 20) {
                var x = abre(c.slice(1));
                if (c[0] === 0) { if (x.m && x.m.ut_metadata && x.metadata_size > 0 && x.metadata_size < 12 * MB) { eu.metaId = x.m.ut_metadata; eu.metaTam = x.metadata_size; t.pedeMeta(eu); } }
                else if (c[0] === 1 && x.msg_type === 1) t.meta(eu, x.piece, c.slice(1 + abre.fim)); else if (c[0] === 1 && x.msg_type === 2) eu.metaId = 0;
                else if (c[0] === 2) t.novos(enderecos(x.added, 6));
            }
        }
    }

    // Teto de conexões novas: 160 de saída, para achar gente logo, e mais 6 por segundo, somando todos os links. Sem ele, um link sem ninguém abria 25 por segundo
    // e a internet da casa inteira parava de aceitar conexão.
    var fichas = 160, fichasEm = agora();
    function podeAbrir() { var a = agora(); fichas = Math.min(160, fichas + (a - fichasEm) / 167); fichasEm = a; if (fichas < 1) return false; fichas--; return true; }

    // ---- Um torrent ----
    function Torrent(hash, trackers) {
        var t = this, vistos = {}, fila = [], esperaInfo = [], metas = {}, contas = [], nasceu = agora(), ultimoAnuncio = 0, buscas = 0;
        t.hash = hash; t.hashB = new Buffer(hash, 'hex'); t.gente = []; t.leitores = []; t.info = null; t.total = 0; t.prontos = {}; t.fazendo = {}; t.guardados = []; t.lista = []; t.uso = 0; t.media = 0; t.baixado = 0; t.ruins = 0; t.pedindo = 0; t.novas = []; t.usado = agora();
        t.novos = function (l) { l.forEach(function (e) { var k = e[0] + ':' + e[1]; if (vistos[k] || /^(0|127)\./.test(e[0]) && !op.local) return; vistos[k] = 1; fila.splice(Math.floor(Math.random() * (fila.length + 1)), 0, [e[0], e[1], 0]); }); t.conecta(); };
        t.conecta = function () {
            if (t.morto || !t.leitores.length && !t.pedindo) return;
            var abrindo = 0, vivos = 0; t.gente.forEach(function (g) { if (g.vivo) vivos++; else abrindo++; });
            while (fila.length && vivos < MAX_GENTE && abrindo < (vivos < 5 ? 40 : 16) && podeAbrir()) { var e = fila.shift(), g = new Pessoa(t, e[0], e[1], vivos < 5 ? 2500 : 4000); g.de = e; t.gente.push(g); abrindo++; }
        };
        t.chegou = function () { if (!t.primeira) t.primeira = agora() - nasceu; };
        t.saiu = function (g) { var i = t.gente.indexOf(g); if (i >= 0) t.gente.splice(i, 1); t.devolve(g); if (g.de && g.de[2] < 2 && (g.vivo || !g.de[2])) { g.de[2]++; setTimeout(function () { if (!t.morto) { fila.push(g.de); t.conecta(); } }, g.vivo ? 15000 : 45000); } if (!t.morto) setTimeout(t.conecta, 50); };

        // Ficha do torrent (nomes, tamanhos e a impressão digital de cada pedaço), pedida às próprias pessoas.
        t.pedeMeta = function (g) {
            if (t.info || !g.metaId) return; var m = metas[g.metaTam] = metas[g.metaTam] || { partes: [], pedidas: [], n: Math.ceil(g.metaTam / BLOCO) }, i, melhor = -1;
            for (i = 0; i < m.n; i++) if (!m.partes[i] && (melhor < 0 || (m.pedidas[i] || 0) < (m.pedidas[melhor] || 0))) melhor = i;
            if (melhor >= 0) { m.pedidas[melhor] = (m.pedidas[melhor] || 0) + 1; g.diz(20, Buffer.concat([new Buffer([g.metaId]), fecha({ msg_type: 0, piece: melhor })])); }
        };
        t.meta = function (g, i, d) {
            var m = metas[g.metaTam]; if (t.info || !m || !(i >= 0 && i < m.n)) return; m.partes[i] = new Buffer(d);
            for (var k = 0; k < m.n; k++) if (!m.partes[k]) { t.pedeMeta(g); return; }
            var b = Buffer.concat(m.partes); if (!igual(sha1(b), t.hashB)) { delete metas[g.metaTam]; t.pedeMeta(g); return; }
            le(abre(b));
        };
        function le(x) {
            var pos = 0, u8 = function (b) { return b.toString('utf8'); };
            t.tam = x['piece length']; t.digitais = x.pieces; t.n = x.pieces.length / 20; t.nome = u8(x['name.utf-8'] || x.name);
            t.arquivos = (x.files || [{ length: x.length, path: [x.name] }]).map(function (f) { var a = { nome: (f['path.utf-8'] || f.path).map(u8).join('/'), ini: pos, tam: f.length }; pos += f.length; return a; });
            t.total = pos; t.info = true; t.comFicha = agora() - nasceu; metas = {};
            t.gente.forEach(function (g) { if (g.cedo && !g.mapa) { g.mapa = new Buffer(Math.ceil(t.n / 8)); g.mapa.fill(0); g.cedo.forEach(function (i) { if (i < t.n) g.mapa[i >> 3] |= 128 >> (i & 7); }); } });
            var f = esperaInfo; esperaInfo = []; f.forEach(function (g) { g(); });
        }
        t.quandoFicha = function (cb) { if (t.info) cb(); else esperaInfo.push(cb); };
        t.escolhe = function (idx, nome) {
            if (idx >= 0 && t.arquivos[idx]) return t.arquivos[idx];
            var alvo = nome && nome.replace(/\\(.)/g, '$1').toLowerCase(), certo = alvo && t.arquivos.filter(function (a) { return a.nome.split('/').pop().toLowerCase() === alvo; })[0];
            return certo || t.arquivos.slice().sort(function (a, b) { var v = /\.(mkv|mp4|avi|m4v|mov|ts|webm)$/i; return v.test(b.nome) - v.test(a.nome) || b.tam - a.tam; })[0];
        };

        function tamDe(i) { return i === t.n - 1 ? t.total - i * t.tam : t.tam; }
        // O que baixar agora, em ordem: para cada leitura aberta, os pedaços a partir do ponto em que ela está.
        t.planeja = function () {
            var l = [], tem = {}, usado = 0, k, vivo = true, leituras = t.leitores.slice().reverse();
            // A TV abre o arquivo várias vezes só para espiar. Leitura nova pede pouco e vai ganhando fôlego conforme lê.
            leituras.forEach(function (r) { r.adiante = Math.max(4 * MB, r.lido * 6); });
            for (k = 0; vivo; k++) { vivo = false; leituras.forEach(function (r) { var i = Math.floor(r.pos / t.tam) + k; if (r.pos >= r.fim || i * t.tam >= r.fim || k && (usado + tamDe(i) > LIMITE * 0.8 || k * t.tam > r.adiante)) return; vivo = true; if (!tem[i]) { tem[i] = 1; l.push(i); usado += tamDe(i); } }); }
            t.lista = l; t.naLista = tem; Object.keys(t.fazendo).forEach(function (i) { if (!tem[i]) solta(i); }); arruma();
            // Os mais rápidos escolhem primeiro: ficam com os pedaços que seguram o vídeo.
            t.gente.slice().sort(function (a, b) { return b.melhor - a.melhor; }).forEach(t.serve);
        };
        function arruma(mais) {
            var teto = LIMITE - (mais || 0); if (t.uso <= teto) return;
            Object.keys(t.prontos).filter(function (i) { return !t.naLista[i]; }).sort(function (a, b) { return t.prontos[a].uso - t.prontos[b].uso; }).forEach(function (i) { if (t.uso > teto) { guarda(+i, t.prontos[i].b); t.uso -= t.prontos[i].b.length; delete t.prontos[i]; } });
            Object.keys(t.fazendo).forEach(function (i) { if (t.uso > teto && !t.naLista[i]) { t.uso -= t.fazendo[i].b.length; delete t.fazendo[i]; } });
        }
        // Começo e fim do arquivo têm o índice do filme, e a TV volta neles a cada pulo: uma cópia pequena fica guardada à parte.
        function guarda(i, b) {
            var a = t.arquivo, ini = i * t.tam; if (!a) return;
            [[a.ini, Math.min(a.ini + 3 * MB, a.ini + a.tam)], [Math.max(a.ini, a.ini + a.tam - 3 * MB), a.ini + a.tam]].forEach(function (f) {
                var de = Math.max(ini, f[0]), ate = Math.min(ini + b.length, f[1]); if (de >= ate || t.guardados.some(function (g) { return g.de <= de && g.ate >= ate; })) return;
                t.guardados.push({ de: de, ate: ate, b: new Buffer(b.slice(de - ini, ate - ini)) });
            });
        }
        // Onde estão os dados de uma posição: no pedaço pronto ou na cópia guardada.
        t.acha = function (pos) {
            var i = Math.floor(pos / t.tam), p = t.prontos[i], k, g; if (p) { p.uso = agora(); return p.b.slice(pos - i * t.tam); }
            for (k = 0; k < t.guardados.length; k++) { g = t.guardados[k]; if (pos >= g.de && pos < g.ate) return g.b.slice(pos - g.de); }
            return null;
        };
        // O vídeo pulou: cancela os pedidos do trecho antigo, para o novo chegar logo. O que já veio fica, se couber.
        function solta(i) { var p = t.fazendo[i]; p.quem.forEach(function (q, b) { if (!q || !q.length) return; q.forEach(function (g) { g.larga(+i, b, true, tamBloco(p, b)); }); p.quem[b] = null; if (b < p.virgem) p.virgem = b; }); }
        function tamBloco(p, b) { return Math.min(BLOCO, p.b.length - b * BLOCO); }
        t.serve = function (g) {
            if (g.preso || !g.vivo || g.fim || !g.mapa || !t.info) return;
            var cabe = (g.lento ? 1 : Math.floor(g.folego)) - g.npedidos, i, p, b, k, a = agora(), devagar = g.lento || g.melhor < t.media * 0.35 && a - g.solto > 3000;
            // Os dois primeiros pedaços seguram o vídeo: quem é rápido repete o que está atrasado na mão de outro.
            for (k = 0; !devagar && k < Math.min(2, t.lista.length) && cabe > 0; k++) {
                i = t.lista[k]; p = t.fazendo[i]; if (!p || !g.temPedaco(i)) continue;
                for (b = 0; b < p.virgem && cabe > 0; b++) { var q = p.quem[b]; if (!p.tem[b] && q && q.length && q.length < 3 && q.indexOf(g) < 0 && a - q[q.length - 1].pedidos[i + ':' + b] > 700 && g.vel >= q[0].vel) { q.push(g); g.pede(i, b, tamBloco(p, b)); cabe--; } }
            }
            for (k = devagar && t.lista.length > 6 ? 4 : 0; k < t.lista.length && cabe > 0; k++) {
                i = t.lista[k]; if (t.prontos[i] || !g.temPedaco(i)) continue; p = t.fazendo[i];
                if (!p) { if (t.uso + tamDe(i) > LIMITE) { arruma(tamDe(i)); if (t.uso + tamDe(i) > LIMITE && k > 1) break; } p = t.fazendo[i] = { b: new Buffer(tamDe(i)), quem: [], tem: [], falta: Math.ceil(tamDe(i) / BLOCO), virgem: 0, conta: crypto.createHash('sha1'), feitos: 0 }; t.uso += p.b.length; }
                for (b = p.virgem; b * BLOCO < p.b.length && cabe > 0; b++) if (!p.tem[b] && !(p.quem[b] && p.quem[b].length)) { p.quem[b] = [g]; g.pede(i, b, tamBloco(p, b)); cabe--; if (b === p.virgem) p.virgem++; }
            }
        };
        t.devolve = function (g) { Object.keys(g.pedidos).forEach(function (k) { var x = k.split(':'), p = t.fazendo[x[0]], b = +x[1]; if (p && p.quem[b]) { p.quem[b] = p.quem[b].filter(function (o) { return o !== g; }); if (b < p.virgem) p.virgem = b; } }); g.pedidos = {}; g.npedidos = 0; };
        t.bloco = function (g, i, ini, d) {
            var b = ini / BLOCO, p = t.fazendo[i]; g.larga(i, b); g.baixou += d.length; g.janela += d.length; g.ultimo = agora(); g.lento = false; g.lentoEm = 0; if (g.folego < 160) g.folego++; t.baixado += d.length;
            if (p && b === Math.floor(b) && !p.tem[b] && d.length === tamBloco(p, b)) {
                d.copy(p.b, ini); p.tem[b] = 1; p.falta--;
                // Confere conforme chega, em ordem: um pedaço de 16 MB de uma vez pararia a TV.
                while (p.tem[p.feitos]) { p.conta.update(p.b.slice(p.feitos * BLOCO, p.feitos * BLOCO + tamBloco(p, p.feitos))); p.feitos++; }
                (p.quem[b] || []).forEach(function (o) { if (o !== g) o.larga(i, b, true, d.length); }); p.quem[b] = null; (p.deu = p.deu || []).indexOf(g) < 0 && p.deu.push(g);
                if (!p.falta) termina(i, p);
            }
            t.serve(g);
        };
        function termina(i, p) {
            delete t.fazendo[i];
            if (!igual(p.conta.digest(), t.digitais.slice(i * 20, i * 20 + 20))) { t.uso -= p.b.length; t.ruins++; p.deu.forEach(function (g) { g.erros = (g.erros || 0) + 1; if (p.deu.length === 1 || g.erros > 2) { g.de[2] = 9; g.sai(); } }); return; }
            t.prontos[i] = { b: p.b, uso: agora() }; t.novas.push(i);
            arruma(); t.leitores.slice().forEach(function (r) { r.anda(); });
        }
        // Devolver também: manda a quem pede o que ainda está na memória, até 4 pessoas e sem disputar com o vídeo.
        t.quer = function (g) { var n = t.gente.filter(function (o) { return o.livre; }).length; if (!g.livre && n < 4) { g.livre = true; g.diz(1); } };
        t.envia = function (g, i, ini, n) { var p = t.prontos[i]; if (!g.livre) return; if (!p || n > BLOCO * 2 || ini + n > p.b.length) { g.livre = false; g.diz(0); return; } if (t.enviou > MB / 2 || g.s.bufferSize > 4 * BLOCO) return; t.enviou += n; g.diz(7, Buffer.concat([u32(i), u32(ini), p.b.slice(ini, ini + n)])); };

        t.procura = function () { ultimoAnuncio = agora(); buscas++; trackers.forEach(function (x) { var u = url.parse(x); if (u.protocol === 'udp:') anunciaUdp(t, u, t.novos); else if (/^https?:$/.test(u.protocol)) anunciaHttp(t, u, t.novos); }); if (ENTRADAS.length) procuraDht(t, t.novos); };
        t.velocidade = function () { var n = 0; contas.forEach(function (x) { n += x; }); return contas.length ? n / contas.length : 0; };
        var antes = 0, laco = setInterval(function () {
            var a = agora(); contas.push(t.baixado - antes); antes = t.baixado; if (contas.length > 5) contas.shift(); t.enviou = 0;
            var soma = 0, quantos = 0, novas = t.novas.filter(function (i) { return t.prontos[i]; }); t.novas = [];
            if (novas.length) { var aviso = Buffer.concat(novas.map(function (i) { return Buffer.concat([u32(5), new Buffer([4]), u32(i)]); })); t.gente.forEach(function (g) { if (g.vivo) g.crua(aviso); }); }
            t.gente.forEach(function (g) { if (g.melhor > 0) { soma += g.melhor; quantos++; } }); t.media = quantos ? soma / quantos : 0;
            t.gente.slice().forEach(function (g) {
                g.vel = g.vel ? g.vel * 0.7 + g.janela * 0.3 : g.janela; g.janela = 0; g.melhor = Math.max(g.vel, g.melhor * 0.985); if (!g.vivo) return; g.folego = Math.max(4, Math.min(g.folego, 6 + g.melhor * 3 / BLOCO));
                var parado = a - Math.max(g.ultimo, g.pediu || a);
                if (g.npedidos && parado > 4000 && !g.lento) { g.lento = true; g.lentoEm = g.lentoEm || a; t.devolve(g); t.serve(g); }
                if (g.lentoEm && a - g.lentoEm > 25000 || g.preso && a - g.desde > 60000 && a - g.ultimo > 60000 && fila.length) g.sai();
                else if (a - (g.falei || g.desde) > 60000) { g.falei = a; g.crua(u32(0)); }
                if (!t.info && g.metaId && a - (g.pediMeta || 0) > 3000) { g.pediMeta = a; t.pedeMeta(g); }
            });
            t.gente.forEach(t.serve); t.conecta();
            var bons = t.gente.filter(function (g) { return g.vivo; }).length;
            if (t.leitores.length && a - ultimoAnuncio > (bons < 4 ? Math.min(120000, 15000 * Math.pow(2, buscas - 1)) : bons < 15 ? 60000 : 300000)) t.procura();
            if (t.leitores.length) t.usado = a; else if (a - t.usado > (op.descanso || 180000)) t.morre();
        }, 1000);
        t.morre = function () { if (t.morto) return; t.morto = true; clearInterval(laco); t.gente.slice().forEach(function (g) { g.sai(); }); t.prontos = {}; t.fazendo = {}; t.guardados = []; t.uso = 0; if (torrents[hash] === t) delete torrents[hash]; };
        t.resumo = function () { var v = t.gente.filter(function (g) { return g.vivo; }); return { nome: t.nome || '', peers: v.length, livres: v.filter(function (g) { return !g.preso; }).length, fila: fila.length, achados: Object.keys(vistos).length, downloadSpeed: Math.round(t.velocidade()), baixado: t.baixado, memoria: t.uso, ruins: t.ruins, primeira: t.primeira || 0, ficha: t.comFicha || 0, leituras: t.leitores.length, pedaco: t.tam || 0 }; };
        t.procura();
    }

    // ---- Entrega por http ----
    var TIPOS = { mkv: 'video/x-matroska', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', avi: 'video/x-msvideo', ts: 'video/mp2t', mov: 'video/quicktime' };
    function entrega(t, arq, q, r) {
        var m = /^bytes=(\d*)-(\d*)$/.exec(q.headers.range || ''), a = 0, z = arq.tam - 1;
        if (m && (m[1] || m[2])) { if (m[1]) { a = +m[1]; if (m[2]) z = Math.min(z, +m[2]); } else a = Math.max(0, arq.tam - m[2]); } else m = null;
        if (a > z) { r.writeHead(416, { 'Content-Range': 'bytes */' + arq.tam }); r.end(); return; }
        var h = { 'Content-Type': TIPOS[arq.nome.split('.').pop().toLowerCase()] || 'application/octet-stream', 'Content-Length': z - a + 1, 'Accept-Ranges': 'bytes' };
        if (m) h['Content-Range'] = 'bytes ' + a + '-' + z + '/' + arq.tam;
        r.writeHead(m ? 206 : 200, h); if (q.method === 'HEAD') { r.end(); return; }
        var l = { pos: arq.ini + a, fim: arq.ini + z + 1, lido: 0, adiante: 0 }, cheio = false, acabou = false, ultimo = -1; t.arquivo = arq;
        function larga() { if (acabou) return; acabou = true; var i = t.leitores.indexOf(l); if (i >= 0) t.leitores.splice(i, 1); t.usado = agora(); if (t.leitores.length) t.planeja(); }
        l.anda = function () {
            while (!acabou && !cheio && l.pos < l.fim) {
                var b = t.acha(l.pos), i = Math.floor(l.pos / t.tam); if (i !== ultimo) { ultimo = i; if (!b || t.prontos[i]) t.planeja(); b = t.acha(l.pos); } if (!b) return;
                b = b.slice(0, Math.min(131072, l.fim - l.pos)); l.pos += b.length; l.lido += b.length;
                if (!r.write(b)) { cheio = true; r.once('drain', function () { cheio = false; l.anda(); }); }
            }
            if (!acabou && l.pos >= l.fim) { larga(); r.end(); }
        };
        r.on('close', larga); r.on('error', larga); t.leitores.push(l); if (!t.acha(l.pos)) t.planeja(); t.conecta(); l.anda();
    }
    var atraso = 0, batida = agora(), pulso = setInterval(function () { var a = agora(); atraso = Math.max(atraso * 0.98, a - batida - 200); batida = a; if (op.aoSobrar && a - chamado > (op.sobra || 120000) && !Object.keys(torrents).length) { desliga(); op.aoSobrar(); } }, 200);
    var chamado = agora(), servidor = http.createServer(function (q, r) {
        chamado = agora(); var u = url.parse(q.url, true), c = u.pathname.split('/'), hash = (c[1] || '').toLowerCase(), o = q.headers.origin, t;
        if (o && (/^http:\/\/127\.0\.0\.1:\d+$/.test(o) || o === 'null' || o === 'file://')) r.setHeader('Access-Control-Allow-Origin', o);
        function json(x) { r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(x)); }
        if (u.pathname === '/stats.json') { var m = process.memoryUsage(); json({ motor: 1, versao: ligaMotor.versao, node: process.version, memoria: m.rss, livre: os.freemem(), total: os.totalmem(), atraso: Math.round(atraso), torrents: Object.keys(torrents).length }); return; }
        if (!/^[0-9a-f]{40}$/.test(hash)) { r.writeHead(404); r.end(); return; }
        t = torrents[hash];
        // O app saiu do filme: larga a memória e as conexões na hora, sem esperar o descanso.
        if (c[2] === 'remove') { if (t) t.morre(); json({}); return; }
        if (c[2] === 'stats.json') { if (t) json(t.resumo()); else { r.writeHead(404); r.end(); } return; }
        if (!t) {
            // Um filme por vez: a memória da TV é pouca.
            Object.keys(torrents).forEach(function (k) { if (!torrents[k].leitores.length) torrents[k].morre(); });
            var tr = [].concat(u.query.tr || []).map(function (x) { return String(x).replace(/^tracker:/, ''); }).filter(function (x) { return /^(udp|https?):\/\//.test(x); });
            tr = tr.concat(TRACKERS).filter(function (x, i, l) { return l.indexOf(x) === i; }).slice(0, 16); t = torrents[hash] = new Torrent(hash, tr);
        }
        var foi = false, prazo = setTimeout(function () { if (foi) return; foi = true; deixa(); r.writeHead(504); r.end(); }, 90000);
        t.pedindo++; var conta = true; function deixa() { if (conta) { conta = false; t.pedindo--; } }
        r.on('close', function () { foi = true; clearTimeout(prazo); deixa(); });
        t.usado = agora(); t.conecta(); t.quandoFicha(function () { if (foi) return; foi = true; clearTimeout(prazo); deixa(); entrega(t, t.escolhe(/^\d+$/.test(c[2] || '') ? +c[2] : -1, u.query.f), q, r); });
    });
    // Porta ocupada: já há um motor de pé, e este sai de cena.
    servidor.on('error', function () { desliga(); }); servidor.timeout = 0; servidor.keepAliveTimeout = 5000; servidor.requestTimeout = 0;
    servidor.listen(op.porta === undefined ? 11471 : op.porta, '127.0.0.1');
    function desliga() { if (desligado) return; desligado = true; clearInterval(pulso); Object.keys(torrents).forEach(function (k) { torrents[k].morre(); }); try { servidor.close(); } catch (e) {} try { udp.close(); } catch (e) {} }
    return { servidor: servidor, torrents: torrents, desliga: desliga };
}
ligaMotor({});
