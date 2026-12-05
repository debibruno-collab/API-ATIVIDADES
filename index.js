 const express = require('express');
const fs = require('fs');
const path = require('path');
const app = express();
const PORT = process.env.PORT || 3000;

const SENHA_GERENCIAL = 'GESTOR2026';
const ARQUIVO_DADOS = path.join(__dirname, 'dados.json');

const STATUS_VALIDOS = ['nao_executada', 'parcialmente_executada', 'executada'];

app.use(express.json());
app.use(express.static(__dirname));

const dataHoje = () => {
  const agora = new Date();
  const ano = agora.getFullYear();
  const mes = String(agora.getMonth() + 1).padStart(2, '0');
  const dia = String(agora.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
};

const listaUltimos30Dias = () => {
  const datas = [];
  const base = new Date();
  for (let i = 0; i < 30; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() - i);
    const ano = d.getFullYear();
    const mes = String(d.getMonth() + 1).padStart(2, '0');
    const dia = String(d.getDate()).padStart(2, '0');
    datas.push(`${ano}-${mes}-${dia}`);
  }
  return datas;
};

const dadosIniciais = {
  colaboradores: [
    {
      id: 1,
      codigoAcesso: 'EDU01',
      nome: 'Eduardo',
      atividades: [
        { id: 101, titulo: 'Averiguar apontamento de atividades no sistema' },
        { id: 102, titulo: 'Finalizar atividades no sistema' },
        { id: 103, titulo: 'Gerar romaneio de cargas' },
        { id: 104, titulo: 'Analisar notas pendentes' },
        { id: 105, titulo: 'Giro de estoque' }
      ]
    },
    {
      id: 2,
      codigoAcesso: 'MAT02',
      nome: 'Matheus',
      atividades: [
        { id: 201, titulo: 'Analisar pendencia de fornecedores' },
        { id: 202, titulo: 'Solucionar rejeição de cargas' },
        { id: 203, titulo: 'Finalizar apontamentos de atividades atrasadas' },
        { id: 204, titulo: 'Finalizar termo de cargas' }
      ]
    },
    {
      id: 3,
      codigoAcesso: 'DOU03',
      nome: 'Douglas',
      atividades: [
        { id: 301, titulo: 'Verriifcar separação pendente' },
        { id: 302, titulo: 'Acompanhar inventario' },
        { id: 303, titulo: 'Monitorar stage in' },
        { id: 304, titulo: 'Finalizar lotes pendentes' }
      ]
    }
  ],
  apontamentosDiarios: []
};

function carregarDados() {
  if (!fs.existsSync(ARQUIVO_DADOS)) {
    fs.writeFileSync(ARQUIVO_DADOS, JSON.stringify(dadosIniciais, null, 2));
    return JSON.parse(JSON.stringify(dadosIniciais));
  }
  return JSON.parse(fs.readFileSync(ARQUIVO_DADOS, 'utf8'));
}

function salvarDados(dados) {
  fs.writeFileSync(ARQUIVO_DADOS, JSON.stringify(dados, null, 2));
}

let db = carregarDados();

function pesoStatus(status) {
  if (status === 'executada') return 1;
  if (status === 'parcialmente_executada') return 0.5;
  return 0;
}

function montarChecklistColaborador(colab, data) {
  const checklist = colab.atividades.map(atv => {
    const registro = db.apontamentosDiarios.find(
      ap => ap.colaboradorId === colab.id && ap.atividadeId === atv.id && ap.data === data
    );

    const status = registro && STATUS_VALIDOS.includes(registro.status)
      ? registro.status
      : 'nao_executada';

    return {
      atividadeId: atv.id,
      titulo: atv.titulo,
      data,
      status,
      observacao: registro ? registro.observacao || '' : '',
      marcadoEm: registro ? registro.marcadoEm || null : null
    };
  });

  const executadas = checklist.filter(i => i.status === 'executada').length;
  const parciais = checklist.filter(i => i.status === 'parcialmente_executada').length;
  const naoExecutadas = checklist.filter(i => i.status === 'nao_executada').length;
  const total = checklist.length;

  const pontos = checklist.reduce((acc, item) => acc + pesoStatus(item.status), 0);
  const percentual = total > 0 ? Math.round((pontos / total) * 100) : 0;

  return {
    colaboradorId: colab.id,
    colaborador: colab.nome,
    data,
    executadas,
    parciais,
    naoExecutadas,
    total,
    percentual,
    progresso: `${executadas} exec. / ${parciais} parc. / ${total} total`,
    checklist
  };
}

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.post('/auth/colaborador', (req, res) => {
  const { codigoId } = req.body;
  if (!codigoId) {
    return res.status(400).json({ erro: 'Informe o ID do colaborador' });
  }

  const colab = db.colaboradores.find(
    c => c.codigoAcesso.toUpperCase() === String(codigoId).trim().toUpperCase()
  );

  if (!colab) {
    return res.status(401).json({ erro: 'ID de colaborador inválido' });
  }

  res.json({
    autorizado: true,
    colaboradorId: colab.id,
    nome: colab.nome
  });
});

app.post('/auth/gestor', (req, res) => {
  const { senha } = req.body;
  if (senha !== SENHA_GERENCIAL) {
    return res.status(401).json({ erro: 'Senha gerencial inválida' });
  }
  res.json({ autorizado: true, perfil: 'gestor' });
});

app.get('/checklist', (req, res) => {
  const { codigoId, senhaGestor, data } = req.query;
  const dataConsulta = data || dataHoje();

  const ehGestor = senhaGestor === SENHA_GERENCIAL;
  const colab = ehGestor
    ? db.colaboradores.find(c => c.id === Number(req.query.colaboradorId)) || db.colaboradores[0]
    : db.colaboradores.find(
        c => c.codigoAcesso.toUpperCase() === String(codigoId || '').trim().toUpperCase()
      );

  if (!colab) {
    return res.status(403).json({ erro: 'Acesso negado: informe um ID de colaborador válido' });
  }

  const dadosDia = montarChecklistColaborador(colab, dataConsulta);
  const ultimos30 = listaUltimos30Dias().map(d => {
    const resumo = montarChecklistColaborador(colab, d);
    return {
      data: d,
      executadas: resumo.executadas,
      parciais: resumo.parciais,
      naoExecutadas: resumo.naoExecutadas,
      total: resumo.total,
      percentual: resumo.percentual
    };
  });

  res.json({
    ...dadosDia,
    historico30Dias: ultimos30
  });
});

// Salvar status (nao_executada, parcialmente_executada, executada) e observação/justificativa
app.post('/apontamentos', (req, res) => {
  const { codigoId, senhaGestor, colaboradorId, atividadeId, status, observacao = '', data } = req.body;
  const dataApontamento = data || dataHoje();

  if (!STATUS_VALIDOS.includes(status)) {
    return res.status(400).json({
      erro: 'Status inválido. Use: nao_executada, parcialmente_executada ou executada'
    });
  }

  const ehGestor = senhaGestor === SENHA_GERENCIAL;
  const colab = ehGestor
    ? db.colaboradores.find(c => c.id === Number(colaboradorId))
    : db.colaboradores.find(
        c => c.codigoAcesso.toUpperCase() === String(codigoId || '').trim().toUpperCase()
      );

  if (!colab) {
    return res.status(403).json({ erro: 'Acesso negado para registrar apontamento' });
  }

  const atividade = colab.atividades.find(a => a.id === Number(atividadeId));
  if (!atividade) {
    return res.status(404).json({ erro: 'Atividade não encontrada' });
  }

  const agora = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const obsLimpa = String(observacao || '').trim();

  let registro = db.apontamentosDiarios.find(
    ap => ap.colaboradorId === colab.id && ap.atividadeId === atividade.id && ap.data === dataApontamento
  );

  if (registro) {
    registro.status = status;
    registro.observacao = obsLimpa;
    registro.marcadoEm = status !== 'nao_executada' || obsLimpa ? agora : registro.marcadoEm;
  } else {
    registro = {
      id: db.apontamentosDiarios.length + 1,
      data: dataApontamento,
      colaboradorId: colab.id,
      atividadeId: atividade.id,
      status,
      observacao: obsLimpa,
      marcadoEm: status !== 'nao_executada' || obsLimpa ? agora : null
    };
    db.apontamentosDiarios.push(registro);
  }

  salvarDados(db);
  res.json({ mensagem: 'Apontamento salvo', registro });
});

app.post('/atividades', (req, res) => {
  const { codigoId, senhaGestor, colaboradorId, titulo } = req.body;

  if (!titulo || !titulo.trim()) {
    return res.status(400).json({ erro: 'Informe o título da atividade' });
  }

  const ehGestor = senhaGestor === SENHA_GERENCIAL;
  const colab = ehGestor
    ? db.colaboradores.find(c => c.id === Number(colaboradorId))
    : db.colaboradores.find(
        c => c.codigoAcesso.toUpperCase() === String(codigoId || '').trim().toUpperCase()
      );

  if (!colab) {
    return res.status(403).json({ erro: 'Acesso negado' });
  }

  const novoId = colab.id * 100 + colab.atividades.length + 1;
  const novaAtividade = { id: novoId, titulo: titulo.trim() };
  colab.atividades.push(novaAtividade);
  salvarDados(db);

  res.status(201).json({ mensagem: 'Atividade adicionada', atividade: novaAtividade });
});

app.get('/painel-gestor', (req, res) => {
  const { senhaGestor, data, colaboradorId } = req.query;

  if (senhaGestor !== SENHA_GERENCIAL) {
    return res.status(401).json({ erro: 'Acesso restrito ao gestor' });
  }

  const dataSelecionada = data || dataHoje();
  const datas30 = listaUltimos30Dias();

  const listaFiltrada =
    colaboradorId && colaboradorId !== 'todos'
      ? db.colaboradores.filter(c => c.id === Number(colaboradorId))
      : db.colaboradores;

  const resumoPorColaborador = listaFiltrada.map(colab => {
    const diaAtual = montarChecklistColaborador(colab, dataSelecionada);
    const ultimos30 = datas30.map(d => {
      const r = montarChecklistColaborador(colab, d);
      return {
        data: d,
        executadas: r.executadas,
        parciais: r.parciais,
        naoExecutadas: r.naoExecutadas,
        total: r.total,
        percentual: r.percentual
      };
    });

    const somaPercentual30 = ultimos30.reduce((acc, item) => acc + item.percentual, 0);
    const media30Dias = ultimos30.length > 0 ? Math.round(somaPercentual30 / ultimos30.length) : 0;

    return {
      ...diaAtual,
      media30Dias,
      historico30Dias: ultimos30
    };
  });

  const totalGeralAtividades = resumoPorColaborador.reduce((acc, c) => acc + c.total, 0);
  const pontosGerais = resumoPorColaborador.reduce((acc, c) => {
    const p = c.checklist.reduce((s, item) => s + pesoStatus(item.status), 0);
    return acc + p;
  }, 0);
  const percentualGeral =
    totalGeralAtividades > 0 ? Math.round((pontosGerais / totalGeralAtividades) * 100) : 0;

  res.json({
    data: dataSelecionada,
    datas30Dias: datas30,
    totalGeralAtividades,
    percentualGeral,
    colaboradores: resumoPorColaborador
  });
});

app.listen(PORT, () => {
  console.log(`Sistema rodando em http://localhost:${PORT}`);
});