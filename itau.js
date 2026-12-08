/* Gastos da Casa: conferir a fatura do Itaú (Excel exportado pelo app do banco). */
/* ---------- Conferir com a fatura do Itaú ---------- */
// O app do Itaú exporta a fatura em Excel. O arquivo é lido aqui mesmo, no aparelho,
// e comparado com a aba do cartão do mesmo mês. Nada é gravado sem um toque em "Lançar",
// "Corrigir" ou "Apagar".
var CONF = null;
var MESES_N = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
var MESES_T = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

function carregarXlsx() {
  if (window.XLSX) return Promise.resolve();
  return new Promise(function (ok, erro) {
    var s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    s.onload = ok;
    s.onerror = function () { erro(new Error('Não consegui abrir o leitor de Excel. Confira a internet e tente de novo.')); };
    document.head.appendChild(s);
  });
}

function abrirFaturaItau(inp) {
  var arq = inp.files && inp.files[0];
  inp.value = '';
  if (!arq) return;
  limparMsg();
  $('confRes').innerHTML = '<div class="card vazio">Lendo a fatura…</div>';
  carregarXlsx().then(function () {
    return arq.arrayBuffer();
  }).then(function (buf) {
    var wb = XLSX.read(buf, { type: 'array' });
    var linhas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null });
    CONF = { itau: lerFaturaItau(linhas), aviso: '' };
    return recalcularConf();
  }).catch(function (e) {
    $('confRes').innerHTML = '<div class="aviso erro">' + esc(e.message) + '</div>';
  });
}

// Data da célula do Excel (número de série ou texto dd/mm/aaaa) em aaaa-mm-dd.
function isoCelula(v) {
  if (typeof v === 'number' && v > 20000) {
    var d = new Date(Math.round((v - 25569) * 864e5));
    return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2);
  }
  var m = String(v == null ? '' : v).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : '';
}
function brData(iso) { return iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : ''; }
function numCelula(v) {
  if (typeof v === 'number') return v;
  var s = String(v == null ? '' : v).replace(/[R$\s]/g, '');
  if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
  var n = parseFloat(s);
  return isNaN(n) ? NaN : n;
}

function lerFaturaItau(linhas) {
  var mes = -1, ano = 0, cab = -1, col = {};
  for (var i = 0; i < linhas.length && cab < 0; i++) {
    var l = linhas[i] || [];
    for (var j = 0; j < l.length; j++) {
      var t = normal(l[j]);
      var m = mes < 0 && t.match(/fatura.*?([a-z]+)\/(\d{4})/);
      if (m && MESES_N.indexOf(m[1]) >= 0) { mes = MESES_N.indexOf(m[1]); ano = Number(m[2]); }
      if (t === 'data' && normal(l[j + 1]) === 'lancamento') {
        cab = i;
        l.forEach(function (c, k) { if (c != null) col[normal(c)] = k; });
      }
    }
  }
  if (cab < 0) throw new Error('Esse arquivo não parece a fatura exportada pelo app do Itaú.');
  if (mes < 0) throw new Error('Não achei o mês da fatura no arquivo.');
  var itens = [];
  for (var r = cab + 1; r < linhas.length; r++) {
    var L = linhas[r] || [];
    var loja = String(L[col['lancamento']] == null ? '' : L[col['lancamento']]).trim();
    if (/^subtotal/i.test(normal(L[col['lancamento']])) || /^subtotal/i.test(normal(L[col['data']]))) break;
    var iso = isoCelula(L[col['data']]);
    var valor = numCelula(L[col['valor']]);
    if (!iso || !loja || isNaN(valor)) continue;
    if (/pagamento efetuado/i.test(loja)) continue;
    var pm = String(L[col['parcelamento']] || '').match(/(\d+)\s*de\s*(\d+)/i);
    var adicional = /adicional/i.test(String(L[col['titularidade']] || ''));
    var quem = String(L[col['nome']] || '').trim().split(/\s+/)[0] || '';
    if (/^carol/i.test(quem)) quem = 'Carol';
    itens.push({
      iso: iso, loja: loja, valor: Math.round(valor * 100) / 100,
      parc: pm ? { k: Number(pm[1]), n: Number(pm[2]) } : null,
      quem: adicional ? quem.charAt(0).toUpperCase() + quem.slice(1).toLowerCase() : ''
    });
  }
  var ate = itens.reduce(function (a, x) { return x.iso > a ? x.iso : a; }, '');
  return { mes: mes, ano: ano, itens: itens, ate: ate };
}

function recalcularConf() {
  var f = CONF.itau, y = window.scrollY;
  return chamar('appFatura', PIN, 0).then(function (atual) {
    var desl = (f.ano * 12 + f.mes) - (atual.ano * 12 + atual.mesNum);
    return desl === 0 ? atual : chamar('appFatura', PIN, desl);
  }).then(function (r) {
    if (r.erro) throw new Error(r.erro);
    r.itens.forEach(function (x) { x.ano = r.ano; x.mesNum = r.mesNum; });
    CONF.app = r;
    CONF.res = compararFatura(f.itens, r.itens);
    mostrarConf();
    window.scrollTo(0, y);
    sugerirConf();
  });
}

function dias(a, b) { return Math.abs(Date.parse(a) - Date.parse(b)) / 864e5; }
function palavras(s) {
  return normal(s).replace(/[^a-z0-9]+/g, ' ').split(' ').filter(function (t) {
    return t.length >= 3 && ['ltda', 'com', 'comercio', 'sao', 'paulo', 'loja', 'lojas'].indexOf(t) < 0;
  });
}
function parecido(a, b) {
  var pa = palavras(a), pb = palavras(b);
  return pa.some(function (x) {
    return pb.some(function (y) {
      return x === y || (Math.min(x.length, y.length) >= 4 && (x.indexOf(y) >= 0 || y.indexOf(x) >= 0));
    });
  });
}
function nomeItau(s) {
  s = String(s).replace(/\s*\d{2}\/\d{2}\s*$/, '').replace(/^[A-Z]{2,3}\s*\*\s*/, '')
    .replace(/[*_]+/g, ' ').replace(/-CT\b.*$/i, '').replace(/\s+/g, ' ').trim();
  return s.split(' ').map(function (p) {
    return p.length <= 2 ? p.toLowerCase() : p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
  }).join(' ');
}

function compararFatura(itau, app) {
  var usados = {}, res = { ok: [], falta: [], antigas: [], dif: [], estorno: [], soPlan: [] };
  var pos = itau.filter(function (x) { return x.valor > 0.04; });
  var neg = itau.filter(function (x) { return x.valor < -0.04; });
  pos.forEach(function (p) { p.anulada = null; });

  // Estorno: anula a compra da própria fatura com o mesmo valor e nome parecido.
  neg.forEach(function (n) {
    var c = pos.filter(function (p) { return !p.anulada && Math.abs(p.valor + n.valor) < 0.015 && parecido(p.loja, n.loja); })[0];
    var e = { item: n, compra: c || null, plan: null };
    if (c) c.anulada = e;
    res.estorno.push(e);
  });

  function achar(it, teste) {
    var melhor = -1, md = Infinity;
    app.forEach(function (x, i) {
      if (usados[i] || !teste(x)) return;
      var d = dias(x.iso, it.iso);
      if (d < md) { md = d; melhor = i; }
    });
    return melhor;
  }
  function mesmoValor(x, it) { return Math.abs(x.valor - it.valor) < 0.015; }

  var resto = [];
  pos.forEach(function (it) {
    var i = achar(it, function (x) { return mesmoValor(x, it) && dias(x.iso, it.iso) <= 3; });
    if (i < 0) i = achar(it, function (x) { return mesmoValor(x, it) && (it.parc || x.parc); });
    if (i < 0) i = achar(it, function (x) { return mesmoValor(x, it) && dias(x.iso, it.iso) <= 7 && parecido(x.nome, it.loja); });
    if (i >= 0) {
      usados[i] = true;
      if (it.anulada) it.anulada.plan = app[i]; // compra devolvida que continua lançada
      else res.ok.push(it);
      return;
    }
    if (!it.anulada) resto.push(it);
  });

  // Sem par pelo valor: mesma loja e data perto, mas valor diferente.
  resto.forEach(function (it) {
    var i = achar(it, function (x) { return !x.parc && dias(x.iso, it.iso) <= 3 && parecido(x.nome, it.loja); });
    if (i >= 0) { usados[i] = true; res.dif.push({ item: it, plan: app[i] }); return; }
    if (it.parc && it.parc.k > 1) res.antigas.push(it);
    else res.falta.push(it);
  });

  // Lançados na planilha, sem par na fatura, dentro do período da fatura.
  var avulsas = pos.filter(function (x) { return !x.parc; }).map(function (x) { return x.iso; }).sort();
  var de = avulsas[0] || '', ate = avulsas[avulsas.length - 1] || '';
  app.forEach(function (x, i) {
    if (!usados[i] && !x.parc && x.iso >= de && x.iso <= ate) res.soPlan.push(x);
  });
  return res;
}

function opcoesCat(sel) {
  return '<option value="">Categoria…</option>' + CATS.concat(['Excepcionais']).map(function (c) {
    return '<option' + (c === sel ? ' selected' : '') + '>' + esc(c) + '</option>';
  }).join('');
}

function mostrarConf() {
  var f = CONF.itau, r = CONF.res, h = '';
  var total = r.ok.length + r.falta.length + r.antigas.length + r.dif.length;
  var pendente = r.falta.length + r.antigas.length + r.dif.length + r.estorno.filter(function (e) { return e.plan; }).length;
  h += '<div class="card"><h3>Fatura do Itaú · ' + MESES_T[f.mes] + '/' + f.ano + '</h3>' +
    '<div class="dica">Lançamentos até ' + brData(f.ate) + '. ' + r.ok.length + ' de ' + total +
    ' já estão na planilha.</div>' +
    (CONF.aviso ? '<div class="aviso ok" style="margin:8px 0 0">' + esc(CONF.aviso) + '</div>' : '') +
    (!pendente ? '<div class="aviso ok" style="margin:8px 0 0">Nada faltando nesta fatura.</div>' : '') +
    '<button class="btn peq sec" onclick="fecharConf()">Fechar conferência</button></div>';

  if (r.falta.length) {
    h += '<div class="card"><h3>Faltando na planilha (' + r.falta.length + ')</h3>' + r.falta.map(function (it, i) {
      var nome = it.sug || (nomeItau(it.loja) + (it.quem ? ' (' + it.quem + ')' : ''));
      return '<div class="fixa"><div class="topo"><span class="nomef">' + esc(it.loja) + '</span><span class="rval">' + moeda(it.valor) + '</span></div>' +
        '<div class="s">' + brData(it.iso) + (it.parc ? ' · parcela 1 de ' + it.parc.n : '') + (it.quem ? ' · ' + esc(it.quem) : '') + '</div>' +
        '<input id="cfN' + i + '" value="' + esc(nome) + '" aria-label="Descrição" style="margin-top:8px">' +
        '<div class="pend-linha" style="margin-top:8px"><select id="cfC' + i + '">' + opcoesCat(it.cat) + '</select>' +
        '<button class="btn peq" style="margin-top:0" onclick="confLancar(' + i + ',this)">Lançar</button></div>' +
        (it.parc && it.parc.n > 1 ? '<div class="dica parc-info">Lança as ' + it.parc.n + ' parcelas, a partir desta fatura.</div>' : '') +
        '</div>';
    }).join('') + '</div>';
  }

  if (r.dif.length) {
    h += '<div class="card"><h3>Valor diferente (' + r.dif.length + ')</h3>' + r.dif.map(function (d, i) {
      return '<div class="fixa"><div class="topo"><span class="nomef">' + esc(d.plan.nome) + '</span><span class="rval">' + moeda(d.item.valor) + '</span></div>' +
        '<div class="s">' + brData(d.item.iso) + ' · na planilha: ' + moeda(d.plan.valor) + ' · na fatura: ' + moeda(d.item.valor) + '</div>' +
        '<button class="btn peq" onclick="confCorrigir(' + i + ',this)">Corrigir para ' + moeda(d.item.valor) + '</button></div>';
    }).join('') + '</div>';
  }

  var estornos = r.estorno.filter(function (e) { return e.plan; });
  if (estornos.length) {
    h += '<div class="card"><h3>Compras estornadas ainda lançadas (' + estornos.length + ')</h3>' + estornos.map(function (e) {
      var i = r.estorno.indexOf(e);
      return '<div class="fixa"><div class="topo"><span class="nomef">' + esc(e.plan.nome) + '</span><span class="rval">' + moeda(e.plan.valor) + '</span></div>' +
        '<div class="s">Compra de ' + brData(e.plan.iso) + ', devolvida em ' + brData(e.item.iso) + '.</div>' +
        '<button class="btn peq perigo" onclick="confApagar(' + i + ',this)">Apagar da planilha</button></div>';
    }).join('') + '</div>';
  }

  if (r.antigas.length) {
    h += '<div class="card"><h3>Parcelas de compras antigas (' + r.antigas.length + ')</h3>' +
      '<div class="dica">Não estão na planilha. Lance pelo formulário com a data da compra e o total de parcelas.</div>' +
      r.antigas.map(function (it) {
        return '<div class="tot"><span>' + esc(it.loja) + '<span class="dica" style="display:block;margin:2px 0 0">' + brData(it.iso) +
          ' · parcela ' + it.parc.k + ' de ' + it.parc.n + '</span></span><span>' + moeda(it.valor) + '</span></div>';
      }).join('') + '</div>';
  }

  var outros = r.estorno.filter(function (e) { return !e.plan; });
  if (outros.length) {
    h += '<div class="card"><h3>Estornos e créditos (' + outros.length + ')</h3>' +
      '<div class="dica">A compra devolvida não está na planilha. Nada a fazer.</div>' +
      outros.map(function (e) {
        return '<div class="tot"><span>' + esc(e.item.loja) + '<span class="dica" style="display:block;margin:2px 0 0">' + brData(e.item.iso) +
          '</span></span><span>' + moeda(e.item.valor) + '</span></div>';
      }).join('') + '</div>';
  }

  if (r.soPlan.length) {
    h += '<div class="card"><h3>Na planilha, mas não nesta fatura (' + r.soPlan.length + ')</h3>' +
      '<div class="dica">Podem ser do outro cartão ou compras que o Itaú ainda não mostrou. Só para conferir.</div>' +
      r.soPlan.map(function (x) {
        return '<div class="tot"><span>' + esc(x.nome) + '<span class="dica" style="display:block;margin:2px 0 0">' + brData(x.iso) +
          ' · ' + esc(x.cat) + '</span></span><span>' + moeda(x.valor) + '</span></div>';
      }).join('') + '</div>';
  }
  $('confRes').innerHTML = h;
}

// Sugere categoria e nome pelo histórico de lojas, um item por vez.
function sugerirConf() {
  var lista = CONF.res.falta.filter(function (it) { return !it.sugerido; });
  lista.reduce(function (p, it) {
    return p.then(function () {
      return chamar('appSugerir', PIN, it.loja).then(function (s) {
        it.sugerido = true;
        if (!s) return;
        var i = CONF.res.falta.indexOf(it);
        if (s.categoria) { it.cat = s.categoria; var c = $('cfC' + i); if (c && !c.value) c.value = s.categoria; }
        if (s.nome) {
          it.sug = s.nome + (it.quem && s.nome.indexOf(it.quem) < 0 ? ' (' + it.quem + ')' : '');
          var n = $('cfN' + i); if (n && n.value === nomeItau(it.loja) + (it.quem ? ' (' + it.quem + ')' : '')) n.value = it.sug;
        }
      }).catch(function () { it.sugerido = true; });
    });
  }, Promise.resolve());
}

function confFeito(texto) {
  CONF.aviso = texto;
  carregarFatura();
  return recalcularConf();
}
function confErro(b, rotulo) {
  return function (e) {
    b.disabled = false; b.textContent = rotulo;
    mostrar('erro', esc(e.message));
  };
}
function confLancar(i, b) {
  var it = CONF.res.falta[i];
  var nome = $('cfN' + i).value.trim(), cat = $('cfC' + i).value;
  if (!nome) return mostrar('erro', 'Informe a descrição.');
  if (!cat) return mostrar('erro', 'Escolha a categoria.');
  b.disabled = true; b.textContent = 'Lançando…';
  chamar('appLancarCartao', PIN, {
    valor: it.valor, nome: nome, data: it.iso, parcelas: it.parc ? it.parc.n : 1, categoria: cat, smsLinha: 0
  }).then(function (r) {
    return confFeito('Lançado: ' + r.texto + (r.avisos && r.avisos.length ? ' ' + r.avisos.join(' ') : ''));
  }).catch(confErro(b, 'Lançar'));
}
function confCorrigir(i, b) {
  var d = CONF.res.dif[i], x = d.plan;
  b.disabled = true; b.textContent = 'Corrigindo…';
  chamar('appExcluirCartao', PIN, { ano: x.ano, mesNum: x.mesNum, r: x.r, c: x.c, nome: x.nome }).then(function () {
    return chamar('appLancarCartao', PIN, { valor: d.item.valor, nome: x.nome, data: x.iso, parcelas: 1, categoria: x.cat, smsLinha: 0 });
  }).then(function () {
    return confFeito('Corrigido: ' + x.nome + ' agora com ' + moeda(d.item.valor) + '.');
  }).catch(confErro(b, 'Corrigir para ' + moeda(d.item.valor)));
}
function confApagar(i, b) {
  var x = CONF.res.estorno[i].plan;
  if (!confirm('Apagar ' + x.nome + ' (' + moeda(x.valor) + ') da planilha?')) return;
  b.disabled = true; b.textContent = 'Apagando…';
  chamar('appExcluirCartao', PIN, { ano: x.ano, mesNum: x.mesNum, r: x.r, c: x.c, nome: x.nome }).then(function () {
    return confFeito('Apagado: ' + x.nome + ' (' + moeda(x.valor) + ').');
  }).catch(confErro(b, 'Apagar da planilha'));
}
function fecharConf() { CONF = null; $('confRes').innerHTML = ''; }

