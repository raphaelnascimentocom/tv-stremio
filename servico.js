// Roda no Node da TV, dentro do TizenBrew. Recebe o .wgt da página e pede para a própria TV instalar.
(function () {
    'use strict';
    var http = require('http'), net = require('net'), fs = require('fs');
    var ORIGEM = 'http://127.0.0.1:8081', PASTA = '/home/owner/share/tmp/sdk_tools', ARQ = PASTA + '/cinema.wgt';
    var PACOTE = 'RNCinema01', APP = 'RNCinema01.Cinema';
    function num(s) { return new Buffer(s).readUInt32LE(0); }
    var CNXN = num('CNXN'), OPEN = num('OPEN'), OKAY = num('OKAY'), CLSE = num('CLSE'), WRTE = num('WRTE');
    function pacote(cmd, a, b, dados) {
        var d = dados || new Buffer(0), h = new Buffer(24), soma = 0, i;
        for (i = 0; i < d.length; i++) soma += d[i];
        h.writeUInt32LE(cmd, 0); h.writeUInt32LE(a, 4); h.writeUInt32LE(b, 8); h.writeUInt32LE(d.length, 12);
        h.writeUInt32LE(soma >>> 0, 16); h.writeUInt32LE((0xFFFFFFFF - cmd) >>> 0, 20);
        return Buffer.concat([h, d]);
    }
    // Abre um canal no depurador da TV. `envia` é a fila de blocos (um por vez, esperando o OKAY); `pronto` diz quando a resposta basta.
    function canal(nome, envia, pronto, prazo, cb) {
        var s = net.connect(26101, '127.0.0.1'), resto = new Buffer(0), saida = '', remoto = 0, fim = false, fila = envia.slice();
        function acaba(erro) { if (fim) return; fim = true; clearTimeout(relogio); try { s.end(); s.destroy(); } catch (e) {} cb(erro, saida); }
        var relogio = setTimeout(function () { acaba('passou do tempo'); }, prazo);
        s.on('error', function (e) { acaba(e.message); });
        s.on('close', function () { acaba(saida ? null : 'a TV fechou a conexão'); });
        s.on('connect', function () { s.write(pacote(CNXN, 0x01000000, 4096, new Buffer('host::\0'))); });
        s.on('data', function (d) {
            resto = Buffer.concat([resto, d]);
            while (!fim && resto.length >= 24) {
                var cmd = resto.readUInt32LE(0), a = resto.readUInt32LE(4), n = resto.readUInt32LE(12);
                if (resto.length < 24 + n) return;
                var corpo = resto.slice(24, 24 + n); resto = resto.slice(24 + n);
                if (cmd === CNXN) s.write(pacote(OPEN, 1, 0, new Buffer(nome + '\0')));
                else if (cmd === OKAY) { remoto = a; if (fila.length) s.write(pacote(WRTE, 1, remoto, fila.shift())); }
                else if (cmd === WRTE) { saida += corpo.toString(); s.write(pacote(OKAY, 1, a)); if (pronto(saida)) acaba(null); }
                else if (cmd === CLSE) acaba(null);
            }
        });
    }
    function bloco(id, dados, n) { var h = new Buffer(8); h.write(id, 0); h.writeUInt32LE(n === undefined ? dados.length : n, 4); return dados ? Buffer.concat([h, dados]) : h; }
    function empurra(dados, cb) {
        var f = [bloco('SEND', new Buffer(ARQ + ',33261'))], i;
        for (i = 0; i < dados.length; i += 4000) f.push(bloco('DATA', dados.slice(i, i + 4000)));
        f.push(bloco('DONE', null, Math.floor(Date.now() / 1000)));
        canal('sync:', f, function (r) { return /OKAY|FAIL/.test(r); }, 60000, function (e, r) { cb(/OKAY/.test(r) ? null : (e || r || 'sem resposta')); });
    }
    function grava(dados) {
        PASTA.split('/').slice(1).reduce(function (p, x) { p += '/' + x; try { fs.mkdirSync(p); } catch (e) {} return p; }, '');
        fs.writeFileSync(ARQ, dados);
    }
    function existe() { try { return tizen.application.getAppInfo(APP).version || true; } catch (e) { return false; } }
    function manda(cb) { canal('shell:0 vd_appinstall ' + PACOTE + ' ' + ARQ, [], function (r) { return /spend time/.test(r); }, 120000, cb); }
    function aceitou(saida) { return existe() || /install completed|install(ing|ed)?\[100\]/i.test(saida); }
    function instala(dados, cb) {
        var diario = [];
        function tenta(outra) {
            manda(function (e, saida) {
                diario.push(saida.trim(), e ? 'erro: ' + e : '');
                var recusou = /fail|error|denied/i.test(saida);
                if (!recusou && !e && aceitou(saida)) return cb({ ok: true, versao: existe(), saida: diario.join('\n') });
                if (outra) return porRede();
                cb({ ok: false, versao: existe(), saida: diario.join('\n') });
            });
        }
        function porRede() { empurra(dados, function (e) { if (e) { diario.push('envio: ' + e); return cb({ ok: false, saida: diario.join('\n') }); } diario.push('segunda tentativa'); tenta(false); }); }
        try { grava(dados); } catch (e) { diario.push('gravar: ' + e.message); return porRede(); }
        tenta(true);
    }
    var ocupado = false;
    var servidor = http.createServer(function (q, r) {
        function diz(cod, o) { r.writeHead(cod, { 'Access-Control-Allow-Origin': ORIGEM, 'Access-Control-Allow-Headers': 'content-type', 'Content-Type': 'application/json' }); r.end(JSON.stringify(o)); }
        if (q.headers.origin !== ORIGEM) return diz(403, {});
        if (q.method === 'OPTIONS') return diz(200, {});
        if (q.url === '/estado') return diz(200, { node: process.version, instalado: existe() });
        if (q.url === '/abre') { try { tizen.application.launch(APP, function () { diz(200, { ok: true }); }, function (e) { diz(200, { ok: false, erro: e.message }); }); } catch (e) { diz(200, { ok: false, erro: e.message }); } return; }
        if (q.url !== '/instala' || q.method !== 'POST') return diz(404, {});
        if (ocupado) return diz(409, { ok: false, saida: 'já está instalando' });
        ocupado = true;
        var partes = [];
        q.on('data', function (d) { partes.push(d); });
        q.on('end', function () { instala(Buffer.concat(partes), function (o) { ocupado = false; diz(200, o); }); });
    });
    // Outra cópia deste programa já está de pé nesta sessão do TizenBrew: ela atende, e esta sai sem derrubar nada.
    servidor.on('error', function () {});
    servidor.listen(8099, '127.0.0.1');
})();
