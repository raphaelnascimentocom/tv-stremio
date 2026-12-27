// App de TV para Samsung 2018 (Chromium 56): só ES5. Ainda sem conta nem servidor do Mac.
(function () {
    'use strict';

    var ESQ = 37, CIMA = 38, DIR = 39, BAIXO = 40, OK = 13;
    var VOLTAR = [27, 8, 10009, 461];
    var META = 'https://v3-cinemeta.strem.io', LEGENDAS = 'https://opensubtitles-v3.strem.io';
    // Na prévia todo título toca o Sintel, filme livre da Blender Foundation.
    var PASTA_TESTE = 'https://cdn.jsdelivr.net/gh/raphaelnascimentocom/tv-stremio@app-1/teste/';
    var VIDEO = 'https://archive.org/download/Sintel/sintel-2048-stereo_512kb.mp4', VIDEO_ID = 'tt1727587';

    // ---- Utilidades ----
    function $(s, raiz) { return (raiz || document).querySelector(s); }
    function el(tag, classe, texto) {
        var n = document.createElement(tag);
        if (classe) n.className = classe;
        if (texto !== undefined) n.textContent = texto;
        return n;
    }
    function por(pai) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) pai.appendChild(arguments[i]); return pai; }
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
    function capa(id) { return 'https://images.metahub.space/poster/medium/' + id + '/img'; }
    function cena(id) { return 'https://images.metahub.space/background/medium/' + id + '/img'; }

    // ---- Dados do usuário (na prévia, exemplos) ----
    var andamento = le('andamento', null) || [
        { id: 'tt1727587', parte: 0.12 }, { id: 'tt15239678', parte: 0.43 }, { id: 'tt5875444', parte: 0.68, t: 1, e: 3 }, { id: 'tt0314331', parte: 0.3 }
    ];
    var minhaLista = le('lista', null) || ['tt33764258', 'tt9813792', 'tt0457939'];
    function andou(id) { for (var i = 0; i < andamento.length; i++) if (andamento[i].id === id) return andamento[i]; return null; }
    function salvaAndamento(id, parte, ep) {
        andamento = andamento.filter(function (a) { return a.id !== id; });
        if (parte > 0.005 && parte < 0.95) andamento.unshift(ep ? { id: id, parte: parte, t: ep[0], e: ep[1] } : { id: id, parte: parte });
        guarda('andamento', andamento);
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
    var palco = $('#palco'), tela = $('#tela'), fala = $('#fala'), caixaFala = $('#fala');
    function escala() {
        var z = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
        palco.style.transform = z === 1 ? '' : 'translate(' + (window.innerWidth - 1920 * z) / 2 + 'px,' + (window.innerHeight - 1080 * z) / 2 + 'px) scale(' + z + ')';
    }
    window.addEventListener('resize', escala); escala();
    function bateRelogio() { $('#relogio').textContent = hora(new Date()); }
    setInterval(bateRelogio, 10000); bateRelogio();
    function diz(texto) { if (caixaFala.textContent !== texto) fala.textContent = texto || ''; }

    // Troca o fundo só quando o foco para: imagem de 1920 px é o que mais pesa nesta TV.
    var fundos = document.querySelectorAll('#fundo img'), fundoVez = 0, fundoId = null, fundoTimer = null;
    function fundo(id, ja) {
        clearTimeout(fundoTimer);
        if (id === fundoId) return;
        fundoTimer = setTimeout(function () {
            fundoId = id;
            var entra = fundos[1 - fundoVez], sai = fundos[fundoVez];
            entra.onload = function () { if (fundoId !== id) return; entra.classList.add('acesa'); sai.classList.remove('acesa'); fundoVez = 1 - fundoVez; entra.onload = null; };
            entra.onerror = function () { if (fundoId === id) sai.classList.remove('acesa'); };
            entra.src = cena(id);
        }, ja ? 0 : 220);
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
            n.img.onerror = function () { if (n.img.parentNode) n.removeChild(n.img); };
            n.img.src = t.capa || capa(t.id);
            n.insertBefore(n.img, n.barra || null);
        };
        return n;
    }

    // Trilho horizontal: o item em foco encosta na margem esquerda até a ponta da fila.
    function Trilho(ids, op) {
        var eu = this, passo = op.w + op.vao;
        this.i = 0; this.n = ids.length;
        this.no = el('div', 'janela');
        this.no.style.cssText = 'left:0;width:' + (op.largura || 1920) + 'px;top:' + op.topo + 'px;height:' + (op.h + 2 * op.folga) + 'px';
        this.fita = el('div', 'trilho'); this.fita.style.top = op.folga + 'px';
        por(this.no, this.fita);
        this.itens = ids.map(function (id, k) { var c = op.faz(id, op.margem + k * passo, k); clique(c, function () { op.clicou(k); }); por(eu.fita, c); return c; });
        var max = Math.max(0, op.margem * 2 + ids.length * passo - op.vao - (op.largura || 1920));
        this.apaga = function () { eu.itens[eu.i].classList.remove('foco'); };
        this.vai = function (i, foco) {
            eu.i = limita(i, 0, eu.n - 1);
            eu.fita.style.transform = 'translateX(' + -Math.min(max, eu.i * passo) + 'px)';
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
    function abre(t) { if (atual() && atual().sai) atual().sai(); pilha.push(t); mostra(t); }
    function volta() {
        if (pilha.length < 2) return;
        var t = pilha.pop(); if (t.sai) t.sai();
        mostra(atual());
    }

    // ---- Início: uma parede de cartazes por vez ----
    var ALTURA = 800;
    function Inicio() {
        var eu = this, L, linha = 0, col = {}, noTopo = -1, topo = [], trilhos = [], fita, prox, sair = 0;
        this.classe = 'sem-fundo';
        this.no = el('section', 'parede');
        this.entra = function () {
            L = linhas(); linha = limita(linha, 0, L.length - 1);
            eu.no.textContent = '';
            fita = el('div', 'prateleiras'); prox = el('div', 'rotulo depois');
            trilhos = L.map(function (x, l) {
                var d = el('div', 'linha'); d.style.top = 150 + l * ALTURA + 'px';
                var t = new Trilho(x.ids, { w: 400, h: 600, vao: 48, margem: 96, folga: 34, topo: 40, visiveis: 6,
                    faz: function (id, px) { return cartaz(titulo(id), px, 400, 600, x.continuar); },
                    clicou: function (k) { noTopo = -1; linha = l; col[x.nome] = k; foca(); abreFicha(); } });
                por(fita, por(d, el('div', 'rotulo', x.nome), t.no));
                return { d: d, t: t };
            });
            var caixa = el('div', 'topo');
            topo = [['Buscar', Busca], ['Teste da TV', Teste]].map(function (b) {
                var n = el('div', 'botao', b[0]); n.abre = function () { abre(new b[1]()); };
                clique(n, n.abre); por(caixa, n); return n;
            });
            topo.caixa = caixa;
            por(eu.no, fita, prox, caixa);
            foca();
        };
        function coluna() { return limita(col[L[linha].nome] || 0, 0, L[linha].ids.length - 1); }
        function abreFicha() { abre(new Ficha(titulo(L[linha].ids[coluna()]))); }
        function foca() {
            topo.forEach(function (n, k) { n.classList.toggle('foco', k === noTopo); });
            topo.caixa.style.opacity = linha ? 0 : 1;
            prox.textContent = linha < L.length - 1 ? L[linha + 1].nome : '';
            fita.style.transform = 'translateY(' + -linha * ALTURA + 'px)';
            trilhos.forEach(function (x, l) {
                x.d.style.visibility = Math.abs(l - linha) < 2 ? 'visible' : 'hidden';
                x.d.style.opacity = l === linha ? 1 : 0;
                if (Math.abs(l - linha) < 2) x.t.vai(col[L[l].nome] || 0, l === linha && noTopo < 0);
                else x.t.apaga();
            });
            if (noTopo >= 0) { diz(''); return; }
            var t = titulo(L[linha].ids[coluna()]), a = L[linha].continuar && andou(t.id);
            diz(t.nome + '\n' + (a ? (a.t ? episodioDe(a) + ', faltam ' : 'Faltam ') + falta(t) : fatos(t).join(', ')));
        }
        this.tecla = function (k) {
            if (k === OK) { if (noTopo >= 0) topo[noTopo].abre(); else abreFicha(); return; }
            if (k === BAIXO) { if (noTopo >= 0) noTopo = -1; else linha = Math.min(L.length - 1, linha + 1); }
            else if (k === CIMA) { if (linha) linha--; else if (noTopo < 0) noTopo = 0; }
            else if (noTopo >= 0) noTopo = limita(noTopo + (k === DIR ? 1 : -1), 0, topo.length - 1);
            else col[L[linha].nome] = limita(coluna() + (k === DIR ? 1 : -1), 0, L[linha].ids.length - 1);
            foca();
        };
        // Voltar no início: primeiro sobe à primeira linha; duas vezes seguidas fecha o app na TV.
        this.volta = function () {
            if (linha || noTopo >= 0) { linha = 0; noTopo = -1; foca(); return true; }
            if (Date.now() - sair < 3000) { try { window.tizen.application.getCurrentApplication().exit(); } catch (e) {} return true; }
            sair = Date.now(); diz('Voltar de novo para sair');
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
    function mostraFatos(no, t) { no.textContent = ''; fatos(t).forEach(function (x) { por(no, el('span', '', x.charAt(0).toUpperCase() + x.slice(1))); }); }

    // ---- Ficha ----
    // Links de exemplo. No app de verdade vêm dos addons da conta; o primeiro é o que a TV toca melhor.
    var LINKS = [['1080p', '2,3 GB'], ['1080p', '4,1 GB'], ['720p', '1,2 GB'], ['4K', '18 GB']];
    function Ficha(t) {
        var eu = this, serie = t.tipo === 'series', zona = 0, i = 0, acoes = [], botoes = [], painel = null, link = 0;
        var temporadas = [], tempI = 0, eps = [], trilhoEp = null, caixaEp = null, cancela = null, epI = 0;
        this.no = el('section', 'ficha' + (serie ? ' serie' : ''));
        var f = el('div', 'fatos'), barra = el('div', 'acoes'), caixaTemp = el('div', 'temporadas');
        por(this.no, el('h1', '', t.nome), f, el('p', 'frase', t.frase || ''), barra);
        mostraFatos(f, t);

        this.entra = function () { document.body.className = ''; fundo(t.id, true); montaAcoes(); if (serie) montaTemporadas(); foca(); };
        this.sai = function () { if (cancela) cancela(); };

        function epAtual() { var a = andou(t.id); return a && a.t ? [a.t, a.e] : temporadas.length ? [temporadas[0], 1] : [1, 1]; }
        function toca(doZero, ep) { abre(new Player(t, doZero ? 0 : (andou(t.id) || { parte: 0 }).parte, serie ? ep || epAtual() : null)); }
        function montaAcoes() {
            var a = andou(t.id), termina = function (parte) { return function () { return 'Termina às ' + hora(new Date(Date.now() + (t.min || 90) * 60000 * (1 - parte))); }; };
            acoes = [{ nome: a ? 'Continuar' + (a.t ? ' ' + episodioDe(a) : '') : 'Assistir' + (serie ? ' T1 E1' : ''), faz: function () { toca(false); }, diz: termina(a ? a.parte : 0) }];
            if (a) acoes.push({ nome: 'Do começo', faz: function () { toca(true); }, diz: termina(0) });
            acoes.push({ nome: 'Trocar link', faz: abrePainel, diz: function () { return LINKS[link].join(', '); } });
            acoes.push({ nome: 'Minha lista', liga: function () { return minhaLista.indexOf(t.id) >= 0; }, faz: function () {
                var k = minhaLista.indexOf(t.id); if (k >= 0) minhaLista.splice(k, 1); else { TITULOS[t.id] = TITULOS[t.id] || t; minhaLista.unshift(t.id); }
                guarda('lista', minhaLista); foca();
            }, diz: function () { return minhaLista.indexOf(t.id) >= 0 ? 'Na sua lista' : 'Fora da sua lista'; } });
            barra.textContent = '';
            botoes = acoes.map(function (x, k) { var b = el('div', 'botao', x.nome); clique(b, function () { zona = 0; i = k; foca(); x.faz(); }); por(barra, b); return b; });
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
                var agora = new Date().toISOString();
                t.todos = j.meta.videos.filter(function (v) { return v.season > 0 && (v.released || '9') <= agora; })
                    .map(function (v) { return [v.season, v.episode || v.number, v.name || v.title || '']; })
                    .sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
                if (atual() === eu) { usaEpisodios(t.todos); foca(); }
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
            painel = new Painel('Links', LINKS.map(function (l, k) {
                return { nome: l[0], lado: l[1], escolhida: function () { return k === link; }, faz: function () { link = k; fechaPainel(); } };
            }), link);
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
        var eu = this, i = inicio || 0, nos;
        this.no = por(el('div', 'painel'), el('h2', '', nome));
        nos = opcoes.map(function (o, k) {
            var n = el('div', 'opcao' + (o.separa ? ' separa' : '')); n.lado = el('em'); por(n, n.lado, document.createTextNode(o.nome));
            clique(n, function () { i = k; eu.foca(); if (o.faz) o.faz(); });
            por(eu.no, n); return n;
        });
        this.foca = function () {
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
    function Player(t, parte, ep) {
        var eu = this, v = el('video'), nos = false, i = 1, painel = null, some = null, laco = null, recadoTimer = null, alvo = null, buscaTimer = null, seguidas = 0, ultima = 0;
        var lista = null, faixa = null, idioma = le('idioma', 'pob'), tamanho = le('tamanho', 1), atraso = 0, tentativas = 0, fechado = false, comecou = false, velocidade = 1;
        this.classe = 'sem-fundo no-player';
        this.no = el('section', 'player');
        var barra = el('div', 'barra'), linha = el('div', 'linha-tempo'), cheio = el('i'), tempo = el('div', 'tempo'), resta = el('div', 'falta'), fim = el('div', 'fim'), acoes = el('div', 'acoes'), legenda = el('div', 'legenda'), aviso = el('div', 'recado');
        v.setAttribute('playsinline', ''); v.preload = 'auto';
        por(barra, el('h2', '', t.nome + (ep ? ', T' + ep[0] + ' E' + ep[1] : '')), fim, por(linha, cheio), tempo, resta, acoes);
        por(this.no, v, barra, legenda, aviso);
        var bPausa = el('div', 'botao', 'Pausar'), bLeg = el('div', 'botao', 'Legenda'), bVel = el('div', 'botao', 'Velocidade 1x'), bZero = el('div', 'botao', 'Do começo');
        var botoes = [bPausa, bLeg, bVel, bZero], faz = [pausa, abreLegenda, mudaVelocidade, function () { vaiPara(0); }];
        bPausa.style.width = '200px'; bVel.style.width = '330px';
        botoes.forEach(function (b, k) { clique(b, function () { i = k; nos = true; faz[k](); mostraBarra(); }); por(acoes, b); });
        this.no.addEventListener('click', function () { if (!painel) { pausa(); mostraBarra(); } });

        this.entra = function () {
            diz(''); legenda.style.fontSize = TAMANHOS[tamanho][1] + 'px';
            v.src = VIDEO;
            v.addEventListener('loadedmetadata', function () { if (parte) v.currentTime = parte * v.duration; });
            v.addEventListener('playing', function () { comecou = true; recado(''); });
            v.addEventListener('waiting', function () { if (!fechado) recado('Carregando', true); });
            v.addEventListener('canplay', function () { if (aviso.textContent === 'Carregando') recado(''); });
            v.addEventListener('error', function () { if (!fechado) recado('O vídeo não abriu', true); });
            v.addEventListener('ended', function () { salva(); if (atual() === eu) volta(); });
            recado('Carregando', true);
            roda(); laco = setInterval(pinta, 200); buscaLegendas();
        };
        this.sai = function () { if (fechado) return; fechado = true; salva(); clearInterval(laco); clearTimeout(some); clearTimeout(buscaTimer); clearTimeout(recadoTimer); v.pause(); v.removeAttribute('src'); v.load(); };
        function salva() { if (v.duration && comecou) salvaAndamento(t.id, v.currentTime / v.duration, ep); if (!TITULOS[t.id]) TITULOS[t.id] = t; }
        function roda() { var p = v.play(); if (p && p.catch) p.catch(function () { if (!fechado && v.paused) { recado(''); mostraBarra(); } }); }
        function pausa() { if (v.paused) roda(); else v.pause(); }
        function recado(x, fica) { clearTimeout(recadoTimer); aviso.textContent = x; if (x && !fica) recadoTimer = setTimeout(function () { aviso.textContent = ''; }, 3500); }
        function mudaVelocidade() { var V = [1, 1.25, 1.5, 0.75]; velocidade = V[(V.indexOf(velocidade) + 1) % V.length]; v.playbackRate = velocidade; }

        // Junta os toques e pula uma vez só: com vídeo convertido, cada pulo custa segundos.
        function vaiPara(s) {
            if (!v.duration) return;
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
            if (barra.classList.contains('visivel') && d) {
                cheio.style.transform = 'scaleX(' + s / d + ')'; tempo.textContent = relogio(s * 1000);
                resta.textContent = 'Faltam ' + relogio((d - s) * 1000); fim.textContent = 'Termina às ' + hora(new Date(Date.now() + (d - s) * 1000 / velocidade));
                bPausa.textContent = v.paused ? 'Tocar' : 'Pausar'; bVel.textContent = 'Velocidade ' + String(velocidade).replace('.', ',') + 'x';
            }
            if (faixa && alvo === null) { var m = v.currentTime * 1000 - atraso; for (var k = 0; k < faixa.length; k++) if (m >= faixa[k].a && m < faixa[k].b) { x = faixa[k].t; break; } }
            if (legenda.textContent !== x) legenda.textContent = x;
        }

        // Legenda: a lista e o arquivo repetem sozinhos quando a rede falha.
        function buscaLegendas() {
            pedeJson(LEGENDAS + '/subtitles/movie/' + VIDEO_ID + '.json', function (erro, j) {
                if (fechado) return;
                if (erro || !j) { if (++tentativas < 8) setTimeout(function () { if (!fechado) buscaLegendas(); }, 2500); return; }
                lista = ORDEM.map(function (c) { return { c: c, url: (j.subtitles.filter(function (s) { return s.lang === c; })[0] || {}).url }; }).filter(function (x) { return x.url; });
                if (idioma) usaIdioma(idioma, true);
                if (painel) { fechaLegenda(); abreLegenda(); }
            });
        }
        function usaIdioma(c, quieto) {
            idioma = c; if (!quieto) guarda('idioma', c);
            faixa = null; if (!c) return;
            var x = (lista || []).filter(function (l) { return l.c === c; })[0] || (quieto && lista && lista[0]);
            if (!x) return;
            idioma = x.c; var n = 0;
            if (!quieto) recado('Legenda: ' + IDIOMAS[x.c]);
            (function baixa() { pede(x.url, function (erro, txt) { if (fechado || idioma !== x.c) return; if (!erro) faixa = lerSrt(txt); else if (++n < 6) setTimeout(baixa, 2000); else recado('A legenda não carregou'); }); })();
        }
        function abreLegenda() {
            var o = (lista || []).map(function (l) { return { nome: IDIOMAS[l.c], escolhida: function () { return idioma === l.c; }, faz: function () { usaIdioma(l.c); fechaLegenda(); } }; });
            if (!lista) o.push({ nome: 'Procurando legendas' });
            o.push({ nome: 'Desligada', escolhida: function () { return !idioma; }, faz: function () { usaIdioma(''); fechaLegenda(); } });
            o.push({ nome: 'Tamanho', separa: true, lado: function () { return TAMANHOS[tamanho][0]; }, muda: function (d) { tamanho = limita(tamanho + d, 0, 3); guarda('tamanho', tamanho); legenda.style.fontSize = TAMANHOS[tamanho][1] + 'px'; } });
            o.push({ nome: 'Atraso', lado: function () { return String(atraso / 1000).replace('.', ',') + ' s'; }, muda: function (d) { atraso += d * 250; } });
            var k = 0; o.forEach(function (x, n) { if (x.escolhida && x.escolhida()) k = n; });
            painel = new Painel('Legenda', o, k); por(eu.no, painel.no); painel.abre(); eu.no.classList.add('com-painel'); foca();
        }
        function fechaLegenda() { eu.no.classList.remove('com-painel'); painel.fecha(); painel = null; mostraBarra(); }

        this.volta = function () {
            if (painel) { fechaLegenda(); return true; }
            if (nos || (barra.classList.contains('visivel') && !v.paused)) { nos = false; clearTimeout(some); if (v.paused) foca(); else barra.classList.remove('visivel'); return true; }
            return false;
        };
        this.tecla = function (k) {
            if (painel) { painel.tecla(k); return; }
            if (v.error && k === OK) { recado('Carregando', true); v.load(); roda(); return; }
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

    // ---- Teste da TV (temporário) ----
    // Prova quais formatos a TV toca sem o Mac converter, e quanto custa cada seta. O relato fica em window.__teste.
    // Com teste-mac.cjs rodando, o Mac serve os vídeos, recebe o relato e pode mandar outra rodada com a tela aberta.
    var MAC_TESTE = 'http://192.168.0.107:8124/';
    var CASOS = { rodada: 0, setas: true, casos: [['H.264 em MP4, som AAC', 'h264.mp4'], ['H.264 em MKV, som AC3 5.1', 'h264-ac3.mkv'], ['H.265 em MKV, som AAC', 'h265.mkv'],
        ['H.265 10 bits em MKV, som AAC', 'h265-10bits.mkv'], ['H.265 10 bits em MKV, som E-AC3 5.1', 'h265-10bits-eac3.mkv']].map(function (c) { return { nome: c[0], url: PASTA_TESTE + c[1] }; }) };
    function Teste() {
        var eu = this, vivo = true, v = null, nos = [], casos = [], comSetas = false, r = null, espera = null;
        this.classe = 'sem-fundo'; this.no = el('section', 'teste');
        por(this.no, el('h1', '', 'Teste da TV'));
        var quadro = por(eu.no, el('div', 'quadro')).lastChild;
        function marca(k, x) { nos[k].lado.textContent = x; }
        function limpa() { if (v) { v.onerror = null; v.pause(); v.removeAttribute('src'); v.load(); if (v.parentNode) v.parentNode.removeChild(v); v = null; } }
        this.entra = function () { diz('Preparando'); pedeJson(MAC_TESTE + 'casos.json', function (e, j) { if (vivo) rodada(j && j.casos ? j : CASOS, !!e); }, 4000); };
        this.sai = function () { vivo = false; clearTimeout(espera); limpa(); };
        function rodada(j, semMac) {
            nos.forEach(function (n) { eu.no.removeChild(n); });
            casos = j.casos; comSetas = !!j.setas;
            nos = casos.concat(comSetas ? [{ nome: 'Tempo de cada seta' }] : []).map(function (c, k) { var n = el('div', 'opcao', c.nome); n.lado = el('em'); n.insertBefore(n.lado, n.firstChild); n.style.top = 230 + k * 96 + 'px'; por(eu.no, n); return n; });
            r = window.__teste = { rodada: j.rodada, semMac: semMac, navegador: navigator.userAgent, tela: window.innerWidth + 'x' + window.innerHeight, webapis: typeof window.webapis, tizen: typeof window.tizen, casos: [], fim: false };
            diz('Testando'); formato(0);
        }
        function acaba() {
            r.fim = true; guarda('teste', r); diz('Teste concluído');
            if (r.semMac) return;
            var x = new XMLHttpRequest(); x.open('POST', MAC_TESTE + 'relato', true); x.send(JSON.stringify(r));
            (function outra() { espera = setTimeout(function () { pedeJson(MAC_TESTE + 'casos.json', function (e, j) { if (!vivo) return; if (j && j.casos && j.rodada !== r.rodada) rodada(j, false); else outra(); }, 4000); }, 4000); })();
        }
        function formato(k) {
            if (!vivo) return;
            if (k === casos.length) { if (comSetas) setas(k); else acaba(); return; }
            var ini = Date.now(), pronto = false, c = casos[k], d = { url: c.url, passos: [] };
            marca(k, 'Testando');
            v = el('video'); v.width = 640; v.height = 360; por(quadro, v);
            d.canPlay = v.canPlayType(c.tipo || (/mp4$/.test(c.url) ? 'video/mp4' : 'video/x-matroska'));
            ['loadstart', 'loadedmetadata', 'canplay', 'playing', 'waiting', 'stalled', 'suspend', 'abort', 'ended'].forEach(function (n) { v.addEventListener(n, function () { if (!pronto && d.passos.length < 30) d.passos.push(n + ' ' + (Date.now() - ini)); if (n === 'playing' && d.abriu === undefined) d.abriu = Date.now() - ini; }); });
            function fecha() {
                if (pronto || !vivo) return; pronto = true;
                d.levou = Date.now() - ini; d.tempo = +v.currentTime.toFixed(2); d.largura = v.videoWidth; d.duracao = v.duration; d.pronto = v.readyState; d.rede = v.networkState;
                // Só para o relato: a TV decodifica no chip e pode informar zero quadros com o vídeo tocando.
                d.quadros = v.webkitDecodedFrameCount; d.som = v.webkitAudioDecodedByteCount; d.erro = v.error ? v.error.code : 0; d.recado = v.error && v.error.message;
                d.toca = d.tempo > 2 && d.largura > 0; r.casos.push(d);
                marca(k, d.toca ? 'Toca, abriu em ' + String((d.abriu / 1000).toFixed(1)).replace('.', ',') + ' s' : d.erro ? 'Não toca, erro ' + d.erro : 'Não toca, parou em ' + String(d.tempo).replace('.', ',') + ' s');
                limpa(); setTimeout(function () { formato(k + 1); }, 400);
            }
            v.onerror = fecha;
            v.src = c.url; var p = v.play(); if (p && p.catch) p.catch(function (e) { d.play = String(e); });
            (function olha() { if (pronto || !vivo) return; if (v.currentTime > 4 || Date.now() - ini > (c.espera || 20000)) fecha(); else setTimeout(olha, 250); })();
        }
        // Anda numa parede de verdade, fora da vista do foco, e mede o pior intervalo entre quadros.
        function setas(k) {
            marca(k, 'Medindo');
            var x = new Trilho(FILMES, { w: 400, h: 600, vao: 48, margem: 96, folga: 34, topo: 0, visiveis: 6, faz: function (id, px) { return cartaz(titulo(id), px, 400, 600); }, clicou: function () {} });
            x.no.style.zIndex = -1; x.no.style.opacity = .01; por(eu.no, x.no);
            var n = 0, tempos = [];
            (function passo() {
                if (!vivo) return;
                if (n === 24) {
                    tempos.sort(function (a, b) { return a - b; });
                    r.seta = { mediana: Math.round(tempos[12]), pior: Math.round(tempos[23]) };
                    marca(k, r.seta.mediana + ' ms, pior ' + r.seta.pior + ' ms'); eu.no.removeChild(x.no); acaba(); return;
                }
                var t0 = performance.now(); x.vai(n < 12 ? n : 24 - n, true); n++;
                requestAnimationFrame(function () { requestAnimationFrame(function () { tempos.push(performance.now() - t0); setTimeout(passo, 180); }); });
            })();
        }
        this.tecla = function () {};
    }

    // ---- Controle ----
    var MIDIA = [10252, 179, 415, 19, 417, 412, 413];
    document.addEventListener('keydown', function (e) {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        var k = e.keyCode, t = atual(), letra = e.key && e.key.length === 1 ? e.key : '';
        if (t.digita && (k === 8 ? t.temTexto() : /^[a-z0-9 ]$/i.test(letra))) { t.digita(k === 8 ? null : letra); e.preventDefault(); return; }
        if (t.midia && (MIDIA.indexOf(k) >= 0 || k === 32)) { t.midia(k); e.preventDefault(); return; }
        if (k === OK || (k >= 37 && k <= 40)) { e.preventDefault(); if (k === OK && e.repeat) return; t.tecla(k); }
        else if (VOLTAR.indexOf(k) >= 0) { e.preventDefault(); if (!(t.volta && t.volta())) volta(); }
    });
    window.addEventListener('beforeunload', function () { var t = atual(); if (t && t.sai) t.sai(); });

    abre(new Inicio());
    window.__tvok = true;
})();
