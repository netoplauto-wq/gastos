/* Gastos da Casa: conferir o extrato da conta corrente (PDF do Itaú). */
// O PDF é lido aqui mesmo, no aparelho. Só os lançamentos vão para a planilha, e nada é gravado antes de "Confirmar".
// Lê o texto do PDF do extrato Itaú (conta corrente). itens: [{p, x, y, s}] de todas as páginas.
function extratoItau(itens) {
  var linhas = [];
  itens.slice().sort(function (a, b) { return a.p - b.p || b.y - a.y || a.x - b.x; }).forEach(function (it) {
    var l = linhas[linhas.length - 1];
    if (l && l.p === it.p && Math.abs(l.y - it.y) <= 3) l.its.push(it); else linhas.push({ p: it.p, y: it.y, its: [it] });
  });
  var num = function (s) { return Number(String(s).replace(/\./g, '').replace(',', '.')); };
  var res = { saldoAtual: null, periodo: '', futuros: [], lancs: [], saldos: [] }, sec = '', atual = null, pegaSaldo = false;
  linhas.forEach(function (l) {
    l.its.sort(function (a, b) { return a.x - b.x; });
    var col = { d: '', t: '', s: '', v: '', sd: '' };
    l.its.forEach(function (it) {
      var k = it.x < 95 ? 'd' : it.x < 250 ? 't' : it.x < 405 ? 's' : it.x < 495 ? 'v' : 'sd';
      col[k] += (col[k] && !/^[a-zà-ú]/.test(it.s) || (col[k] && k !== 'd') ? (/^[ãçõáéíóúâêô]/i.test(it.s) || /[ãçõáéíóúâêô]$/i.test(col[k].slice(-1)) && !/\s$/.test(col[k]) ? '' : ' ') : '') + it.s;
    });
    var txt = l.its.map(function (i) { return i.s; }).join('').replace(/\s+/g, ' ').trim();
    if (pegaSaldo) { var m0 = txt.match(/R\$\s*(-?[\d.]+,\d{2})/); if (m0) res.saldoAtual = num(m0[1]); pegaSaldo = false; }
    if (/^Saldo em conta$/i.test(txt)) { pegaSaldo = true; return; }
    var mp = txt.match(/Per[ií]odo de visualiza.*?(\d{2}\/\d{2}\/\d{4}) at[ée] (\d{2}\/\d{2}\/\d{4})/i);
    if (mp) { res.periodo = mp[1] + ' a ' + mp[2]; res.ini = mp[1]; res.fim = mp[2]; return; }
    if (/^Lan[çc]amentos futuros$/i.test(txt)) { sec = 'fut'; atual = null; return; }
    if (/^Lan[çc]amentos$/i.test(txt)) { sec = 'lanc'; atual = null; return; }
    if (/^Posi[çc][ãa]o consolidada/i.test(txt)) { sec = 'fim'; atual = null; return; }
    if (sec !== 'fut' && sec !== 'lanc') return;
    if (/^Data\b/.test(col.d)) return;
    var md = col.d.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (md) {
      var iso = md[3] + '-' + md[2] + '-' + md[1];
      if (!col.t && !col.s && col.sd && !col.v) { res.saldos.push({ data: iso, saldo: num(col.sd) }); atual = null; return; }
      atual = { data: iso, tipo: col.t.trim(), desc: col.s.trim(), valor: col.v ? num(col.v) : null };
      (sec === 'fut' ? res.futuros : res.lancs).push(atual);
      return;
    }
    if (atual) {
      if (col.t) atual.tipo = (atual.tipo + ' ' + col.t).trim();
      if (col.s) atual.desc = (atual.desc + ' ' + col.s).trim();
      if (col.v && atual.valor == null) atual.valor = num(col.v);
    }
  });
  return res;
}

var EXT = null;
function carregarPdfJs() {
  if (window.pdfjsLib) return Promise.resolve();
  return new Promise(function (ok, erro) {
    var s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    s.onload = function () {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      ok();
    };
    s.onerror = function () { erro(new Error('Não consegui abrir o leitor de PDF. Confira a internet e tente de novo.')); };
    document.head.appendChild(s);
  });
}

function abrirExtratoItau(inp) {
  var arq = inp.files && inp.files[0];
  inp.value = '';
  if (!arq) return;
  limparMsg();
  $('extratoRes').innerHTML = '<div class="card vazio">Lendo o extrato…</div>';
  carregarPdfJs().then(function () { return arq.arrayBuffer(); }).then(function (buf) {
    return pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
  }).then(function (doc) {
    var itens = [], p = Promise.resolve();
    for (var i = 1; i <= doc.numPages; i++) (function (n) {
      p = p.then(function () { return doc.getPage(n); }).then(function (pg) { return pg.getTextContent(); }).then(function (tc) {
        tc.items.forEach(function (it) { if (String(it.str).trim()) itens.push({ p: n, x: it.transform[4], y: it.transform[5], s: it.str }); });
      });
    })(i);
    return p.then(function () { return itens; });
  }).then(function (itens) {
    var e = extratoItau(itens);
    if (!e.lancs.length && !e.futuros.length) throw new Error('Esse arquivo não parece o extrato da conta corrente do Itaú.');
    $('extratoRes').innerHTML = '<div class="card vazio">Comparando com a planilha…</div>';
    return chamar('appExtratoConferir', PIN, e).then(function (r) { EXT = { ext: e, r: r }; mostrarExtrato(); });
  }).catch(function (err) {
    $('extratoRes').innerHTML = '<div class="aviso erro">' + esc(err.message) + '</div>';
  });
}

function brD(iso) { return iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : ''; }
function nomeExt(p) { return p.desc || p.tipo || ''; }

// Opções para trocar a ação de um lançamento.
function opcoesExt(p) {
  var L = EXT.r.listas[p.ano + '-' + p.mes] || { fixas: [], receitas: [] };
  var o = [], sel = function (v) { return v === p.sel ? ' selected' : ''; };
  if (p.valor < 0) {
    L.fixas.slice().sort(function (a, b) { return (a.pago - b.pago) || a.nome.localeCompare(b.nome); }).forEach(function (f) {
      o.push('<option value="f:' + f.n + '"' + sel('f:' + f.n) + '>' + (p.futuro ? 'Programar: ' : 'Pagar: ') + esc(f.nome) + (f.pago ? ' (já paga)' : '') + '</option>');
    });
    o.push('<option value="x"' + sel('x') + '>' + (p.futuro ? 'Extra nova programada' : 'Lançar como extra nova') + '</option>');
  } else {
    L.receitas.forEach(function (x) {
      o.push('<option value="r:' + x.r + '"' + sel('r:' + x.r) + '>Receber: ' + esc(x.nome) + '</option>');
    });
    o.push('<option value="a"' + sel('a') + '>Receita avulsa</option>');
  }
  o.push('<option value="o"' + sel('o') + '>Fora do mês (só no saldo)</option>');
  o.push('<option value="j"' + sel('j') + '>Já está lançado</option>');
  o.push('<option value="i"' + sel('i') + '>Ignorar (lembrar)</option>');
  return o.join('');
}

function rotuloExt(p) {
  var a = p.sel.split(':')[0];
  if (a === 'f') return (p.futuro ? '→ programar ' : '→ ') + (p.alvoNome || '');
  if (a === 'r') return '→ ' + (p.alvoNome || '') + (p.total != null && p.prevAlvo ? ' · fica ' + moeda(p.total).replace('R$ ', '') + ' de ' + moeda(p.prevAlvo).replace('R$ ', '') : '');
  if (a === 'x') return p.futuro ? '→ extra nova programada' : '→ extra nova';
  if (a === 'a') return '→ receita avulsa';
  if (a === 'o') return '→ fora do mês: entra só no saldo da conta';
  if (a === 'j') return '= ' + (p.motivo || 'já lançado') + (p.alvoNome ? ' · ' + p.alvoNome : '');
  return 'ignorado';
}

function mostrarExtrato() {
  var r = EXT.r, e = EXT.ext;
  r.props.forEach(function (p) {
    if (p.sel == null) {
      p.sel = p.acao === 'f' ? 'f:' + p.alvo : p.acao === 'r' ? 'r:' + p.alvo : p.acao === 'rend' ? 'rend' : p.acao;
      // Item que o app não reconheceu (extra nova ou receita avulsa sem histórico) vem desmarcado: você decide.
      // Compra no débito é exceção: é gasto novo da casa e já vem marcada.
      var novo = (p.acao === 'x' || p.acao === 'a') && !p.motivo && !/compra/i.test(p.tipo || '');
      p.on = p.acao !== 'j' && p.acao !== 'i' && !novo;
    }
  });
  var grupos = [
    ['Marcar como recebido', function (p) { return p.acao === 'r'; }],
    ['Marcar como pago', function (p) { return p.acao === 'f' && !p.futuro; }],
    ['Programar (lançamentos futuros)', function (p) { return p.futuro && (p.acao === 'f' || p.acao === 'x'); }],
    ['Lançar como extra nova', function (p) { return p.acao === 'x' && !p.futuro; }],
    ['Receita avulsa', function (p) { return p.acao === 'a'; }],
    ['Fora do mês', function (p) { return p.acao === 'o'; }]
  ];
  var h = '<div class="card"><h3>Extrato da conta · ' + esc(e.periodo || '') + '</h3>' +
    '<div class="dica">' + e.lancs.length + ' lançamentos lidos' + (e.futuros.length ? ' · ' + e.futuros.length + ' futuros ignorados' : '') + '. O que já está na planilha não entra de novo. Itens novos que o app não conhece vêm desmarcados.</div>';
  if (r.saldoAtual != null) h += '<div class="tot"><span>Saldo no banco</span><span>' + moeda(r.saldoAtual) + '</span></div>';
  if (r.abertura) {
    var difAb = !r.abertura.atual || Math.abs(r.abertura.atual.valor - r.abertura.valor) > 0.009;
    if (EXT.usarAb == null) EXT.usarAb = difAb;
    h += '<div class="xit' + (EXT.usarAb ? ' on' : '') + '" onclick="EXT.usarAb=!EXT.usarAb;mostrarExtrato()"><div class="xck">' + (EXT.usarAb ? '✓' : '') + '</div>' +
      '<div class="xtx"><div>Usar ' + moeda(r.abertura.valor) + ' (saldo em ' + brD(r.abertura.data) + ') como abertura de ' + MESES_T[r.abertura.mes] + '</div>' +
      '<div class="xsub">' + (r.abertura.atual ? 'hoje no app: ' + moeda(r.abertura.atual.valor) : 'ainda não informada') + '</div></div></div>';
  }
  h += '</div>';
  grupos.forEach(function (g) {
    var itens = r.props.filter(g[1]);
    if (!itens.length) return;
    h += '<div class="card"><h3>' + g[0] + ' <span class="xcnt">' + itens.filter(function (p) { return p.on; }).length + ' de ' + itens.length + '</span></h3>' +
      itens.map(linhaExt).join('') + '</div>';
  });
  if (r.rend.length) {
    if (EXT.rendOn == null) EXT.rendOn = true;
    h += '<div class="card"><h3>Rendimentos</h3>' + r.rend.map(function (x) {
      return '<div class="xit' + (EXT.rendOn ? ' on' : '') + '" onclick="EXT.rendOn=!EXT.rendOn;mostrarExtrato()"><div class="xck">' + (EXT.rendOn ? '✓' : '') + '</div>' +
        '<div class="xtx"><div>Rendimentos aplic. automática</div><div class="xsub">' + x.dias.length + ' dias · soma numa receita só do mês</div></div>' +
        '<div class="xvl in">+' + moeda(x.valor).replace('R$ ', '') + '</div></div>';
    }).join('') + '</div>';
  }
  var ja = r.props.filter(function (p) { return p.acao === 'j' || p.acao === 'i'; });
  if (ja.length) {
    h += '<div class="card"><h3>Já lançados ou ignorados <span class="xcnt">' + ja.length + '</span></h3>' +
      '<div class="dica">Se algum não estiver lançado, troque a ação e marque.</div>' + ja.map(linhaExt).join('') + '</div>';
  }
  if (r.semPar.length) {
    h += '<div class="card"><h3>Na planilha, sem par no extrato (' + r.semPar.length + ')</h3>' +
      '<div class="dica">Extras dentro do período que não aparecem no extrato. Só para conferir.</div>' +
      r.semPar.map(function (x) {
        return '<div class="tot"><span>' + esc(x.nome) + '<span class="dica" style="display:block;margin:2px 0 0">dia ' + (x.dia || '–') + '</span></span><span>' + moeda(x.valor) + '</span></div>';
      }).join('') + '</div>';
  }
  var n = r.props.filter(function (p) { return p.on; }).length + (r.rend.length && EXT.rendOn ? 1 : 0) + (r.abertura && EXT.usarAb ? 1 : 0);
  h += '<div class="card"><div class="bot4"><button class="btn" id="extOk" onclick="aplicarExtrato(this)"' + (n ? '' : ' disabled') + '>Confirmar ' + n + '</button>' +
    '<button class="btn sec" onclick="fecharExtrato()">Cancelar</button></div>' +
    '<div class="dica" style="margin-top:8px">O botão Desfazer volta só o último lançamento. Para corrigir os demais, use as abas Conta e Resumo.</div></div>';
  $('extratoRes').innerHTML = h;
}

function linhaExt(p) {
  var a = p.sel.split(':')[0];
  var pedeNome = (a === 'x' || a === 'a');
  return '<div class="xit' + (p.on ? ' on' : '') + '"><div class="xck" onclick="togExt(' + p.id + ')">' + (p.on ? '✓' : '') + '</div>' +
    '<div class="xtx"><div onclick="togExt(' + p.id + ')">' + esc(nomeExt(p)) + '</div>' +
    '<div class="xsub">' + brD(p.data) + ' · ' + esc(rotuloExt(p)) + '</div>' +
    '<select class="xsel" onchange="trocarExt(' + p.id + ',this.value)">' + opcoesExt(p) + '</select>' +
    (pedeNome ? '<input class="xnome" value="' + esc(p.nome || '') + '" oninput="nomeExtrato(' + p.id + ',this.value)" aria-label="Descrição">' : '') +
    '</div><div class="xvl' + (p.valor > 0 ? ' in' : '') + '">' + (p.valor > 0 ? '+' : '−') + moeda(Math.abs(p.valor)).replace('R$ ', '') + '</div></div>';
}
function propExt(id) { return EXT.r.props.filter(function (p) { return p.id === id; })[0]; }
function togExt(id) { var p = propExt(id); p.on = !p.on; mostrarExtrato(); }
function nomeExtrato(id, v) { propExt(id).nome = v; }
function trocarExt(id, v) {
  var p = propExt(id), L = EXT.r.listas[p.ano + '-' + p.mes] || { fixas: [], receitas: [] };
  p.sel = v;
  var t = v.split(':');
  if (t[0] === 'f') { var f = L.fixas.filter(function (x) { return String(x.n) === t[1]; })[0]; p.alvo = Number(t[1]); p.alvoNome = f ? f.nome : ''; }
  if (t[0] === 'r') { var x = L.receitas.filter(function (z) { return String(z.r) === t[1]; })[0]; p.alvo = Number(t[1]); p.alvoNome = x ? x.nome : ''; p.total = null; }
  if ((t[0] === 'x' || t[0] === 'a') && !p.nome) p.nome = nomeExtTitulo(p.desc);
  p.on = t[0] !== 'j';
  mostrarExtrato();
}
function nomeExtTitulo(s) {
  return String(s || '').replace(/\b\d{3,}\b/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase().replace(/(^|\s)(\S)/g, function (m, a, b) { return a + b.toUpperCase(); })
    .replace(/ (De|Da|Do|Das|Dos|E) /g, function (m) { return m.toLowerCase(); });
}

function aplicarExtrato(b) {
  var r = EXT.r, acoes = [];
  r.props.forEach(function (p) {
    if (!p.on) return;
    var t = p.sel.split(':');
    if (t[0] === 'j') return;
    acoes.push({ id: p.id, acao: t[0], ano: p.ano, mes: p.mes, data: p.data, valor: p.valor, desc: p.desc, chave: p.chave,
      alvo: t[1] ? Number(t[1]) : null, nomeAlvo: p.alvoNome || '', nome: p.nome || '', futuro: p.futuro, aprender: true });
  });
  if (r.rend.length && EXT.rendOn) r.rend.forEach(function (x) {
    acoes.push({ acao: 'rend', ano: x.ano, mes: x.mes, data: x.data, valor: x.valor, dias: x.dias, desc: 'Rendimentos' });
  });
  var pacote = { acoes: acoes };
  if (r.abertura && EXT.usarAb) pacote.abertura = { ano: r.abertura.ano, mes: r.abertura.mes, valor: r.abertura.valor };
  if (!acoes.length && !pacote.abertura) return;
  b.disabled = true; b.textContent = 'Gravando ' + (acoes.length + (pacote.abertura ? 1 : 0)) + '…';
  chamar('appExtratoAplicar', PIN, pacote).then(function (res) {
    var h = '<div class="card"><h3>Extrato conferido</h3>' +
      (res.feitos.length ? '<div class="aviso ok" style="margin:6px 0">' + res.feitos.length + ' feitos.</div>' +
        '<div class="dica">' + res.feitos.map(esc).join('<br>') + '</div>' : '') +
      (res.erros.length ? '<div class="aviso erro" style="margin:8px 0">' + res.erros.length + ' com erro:<br>' + res.erros.map(esc).join('<br>') + '</div>' : '') +
      '<button class="btn sec" style="margin-top:10px" onclick="fecharExtrato()">Fechar</button></div>';
    EXT = null;
    $('extratoRes').innerHTML = h;
    try { carregarFixas(); } catch (e) { }
  }).catch(function (e) {
    b.disabled = false; b.textContent = 'Confirmar';
    mostrar('erro', esc(e.message));
  });
}
function fecharExtrato() { EXT = null; $('extratoRes').innerHTML = ''; }
