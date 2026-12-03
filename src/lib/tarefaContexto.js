import { formatCurrency, proposalNumberLabel } from './proposalCalculations.js';
import { contratoNumeroLabel } from './recebimentos.js';
import { PROPOSAL_STATUS_LABEL, CONTRACT_STATUS_LABEL } from './statusLabels.js';

/*
 * Tarefas criadas por automação ("Fazer follow-up: proposta enviada",
 * "Cobrar assinatura do contrato") guardam só o vínculo com a proposta ou o
 * contrato — não com o cliente. Sem buscar esse vínculo, a tela mostra um
 * título genérico e a pessoa não sabe com quem falar. Este módulo junta tudo
 * o que dá contexto a uma tarefa: cliente, contato, documento, valor e se a
 * tarefa ainda faz sentido.
 */

const CLIENTE = 'id, nome, contato_nome, contato_cargo, sindico_nome, whatsapp, contato_telefone';

/** Select de tarefas com cliente, proposta e contrato ligados. */
export const TAREFA_SELECT_CONTEXTO = `*, clients(${CLIENTE}), `
  + `proposals(id, numero, data_proposta, titulo, servico_tipo, valor_total, modelo1_valor_com_desconto, status, sent_at, `
  + `clients(${CLIENTE}), client_contacts(nome, cargo, telefone, whatsapp)), `
  + `contracts(id, numero, data_inicio, status, valor_total, contratante_nome, clients(${CLIENTE}))`;

/**
 * Busca tarefas com contexto. `montar(select)` devolve a consulta. Se o
 * banco recusar o select com vínculos (coluna ou relação ausente), busca
 * sem eles: a tela continua funcionando, só com menos detalhe.
 */
export async function buscarTarefas(montar) {
  const r = await montar(TAREFA_SELECT_CONTEXTO);
  if (r.error && ['PGRST200', 'PGRST100', '42703'].includes(r.error.code)) return montar('*');
  return r;
}

// Status em que a proposta já teve resposta: o follow-up perdeu o sentido.
const PROPOSTA_RESOLVIDA = ['aprovada', 'recusada', 'expirada', 'cancelada', 'arquivada'];

const ehNome = (s) => /\p{L}/u.test(s ?? '');
const primeiroNome = (s) => (s ?? '').trim().split(/\s+/)[0] ?? '';

/**
 * Tudo o que a tela precisa para mostrar uma tarefa sem a pessoa ter de
 * abrir outra página para entender do que se trata.
 */
export function contextoTarefa(tarefa) {
  const proposta = tarefa.proposals ?? null;
  const contrato = tarefa.contracts ?? null;
  const cliente = tarefa.clients ?? proposta?.clients ?? contrato?.clients ?? null;
  const contatoProposta = proposta?.client_contacts ?? null;

  // Nome sem nenhuma letra (um CNPJ ou telefone digitado no campo errado) não serve para chamar a pessoa.
  const nomeDoContato = ehNome(contatoProposta?.nome) ? contatoProposta : null;
  const contatoNome = nomeDoContato?.nome || [cliente?.contato_nome, cliente?.sindico_nome].find(ehNome) || '';
  const contatoCargo = nomeDoContato ? nomeDoContato.cargo : cliente?.contato_cargo;
  // Nome e telefone da mesma pessoa: com o contato da proposta inválido, usa o telefone do cadastro do cliente.
  const telefoneProposta = contatoProposta?.whatsapp || contatoProposta?.telefone || '';
  const telefoneCliente = cliente?.whatsapp || cliente?.contato_telefone || '';
  const telefone = nomeDoContato ? (telefoneProposta || telefoneCliente) : (telefoneCliente || telefoneProposta);
  const nomeCliente = cliente?.nome || contrato?.contratante_nome || '';

  let documento = null;
  if (proposta) {
    const valor = Number(proposta.valor_total) || Number(proposta.modelo1_valor_com_desconto) || null;
    documento = {
      tipo: 'proposta',
      rotulo: proposalNumberLabel(proposta),
      descricao: proposta.titulo || proposta.servico_tipo || '',
      valor,
      status: proposta.status,
      statusLabel: PROPOSAL_STATUS_LABEL[proposta.status] ?? proposta.status,
      link: `/propostas/${proposta.id}`,
      linkLabel: 'Ver proposta',
    };
  } else if (contrato) {
    documento = {
      tipo: 'contrato',
      rotulo: contratoNumeroLabel(contrato),
      descricao: '',
      valor: Number(contrato.valor_total) || null,
      status: contrato.status,
      statusLabel: CONTRACT_STATUS_LABEL[contrato.status] ?? contrato.status,
      link: `/contratos/${contrato.id}`,
      linkLabel: 'Ver contrato',
    };
  }

  // A tarefa ainda faz sentido? Se a proposta já teve resposta ou o contrato
  // já foi assinado, ela pode ser concluída sem fazer nada.
  let jaResolvida = null;
  if (tarefa.origem_automacao === 'proposta_enviada_followup' && proposta && PROPOSTA_RESOLVIDA.includes(proposta.status)) {
    jaResolvida = `A proposta já está como "${documento.statusLabel}". Não precisa mais de follow-up.`;
  }
  if (tarefa.origem_automacao === 'contrato_aguardando_assinatura' && contrato && contrato.status !== 'aguardando_assinatura') {
    jaResolvida = `O contrato já está como "${documento.statusLabel}". Não precisa mais cobrar a assinatura.`;
  }

  return {
    cliente, nomeCliente, contatoNome, contatoCargo, telefone, documento, jaResolvida,
    orientacao: orientacao(tarefa),
    mensagemWhatsapp: mensagemWhatsapp(tarefa, { contatoNome, documento }),
  };
}

/** Uma frase dizendo o que fazer, para quem não lembra por que a tarefa existe. */
function orientacao(tarefa) {
  if (tarefa.descricao) return tarefa.descricao;
  if (tarefa.origem_automacao === 'proposta_enviada_followup') {
    return 'Pergunte se a proposta chegou, se ficou alguma dúvida e quando pretendem decidir.';
  }
  if (tarefa.origem_automacao === 'contrato_aguardando_assinatura') {
    return 'Confirme se o cliente recebeu o contrato e se falta algo para assinar.';
  }
  return '';
}

function mensagemWhatsapp(tarefa, { contatoNome, documento }) {
  const ola = contatoNome ? `Olá, ${primeiroNome(contatoNome)}. Tudo bem?` : 'Olá! Tudo bem?';
  if (tarefa.origem_automacao === 'proposta_enviada_followup' && documento) {
    const sobre = documento.descricao ? ` (${documento.descricao})` : '';
    return `${ola} Aqui é da BDTECH. Passando para saber se você recebeu a nossa proposta ${documento.rotulo}${sobre} `
      + 'e se ficou alguma dúvida. Fico à disposição!';
  }
  if (tarefa.origem_automacao === 'contrato_aguardando_assinatura' && documento) {
    return `${ola} Aqui é da BDTECH. O contrato ${documento.rotulo} está aguardando assinatura. `
      + 'Conseguiu dar uma olhada? Se precisar de algum ajuste, é só me avisar.';
  }
  return `${ola} Aqui é da BDTECH.`;
}

/** "PROP-2026-0012 · Consultoria · R$ 4.800,00" — só o que existir. */
export function resumoDocumento(documento) {
  if (!documento) return '';
  return [documento.rotulo, documento.descricao, documento.valor ? formatCurrency(documento.valor) : '']
    .filter(Boolean).join(' · ');
}

/** "Thiago (Síndico) · (85) 99999-0000" — só o que existir. */
export function resumoContato({ contatoNome, contatoCargo, telefone }) {
  const pessoa = contatoNome ? `${contatoNome}${contatoCargo ? ` (${contatoCargo})` : ''}` : '';
  return [pessoa, telefone].filter(Boolean).join(' · ');
}

/**
 * A automação pode criar a mesma tarefa mais de uma vez (o contrato voltou
 * para "aguardando assinatura", a proposta foi reenviada). Junta as repetidas
 * — mesma origem, mesma proposta/contrato — numa só, a de prazo mais antigo,
 * guardando os ids de todas para concluir juntas.
 */
export function agruparRepetidas(tarefas) {
  const grupos = new Map();
  const soltas = [];
  for (const t of tarefas) {
    const alvo = t.proposal_id || t.contract_id;
    if (!t.origem_automacao || !alvo) { soltas.push({ ...t, ids: [t.id] }); continue; }
    const chave = `${t.origem_automacao}:${alvo}`;
    const atual = grupos.get(chave);
    if (!atual) { grupos.set(chave, { ...t, ids: [t.id] }); continue; }
    const maisAntiga = (t.prazo ?? '') < (atual.prazo ?? '') ? t : atual;
    grupos.set(chave, { ...maisAntiga, ids: [...atual.ids, t.id] });
  }
  return [...soltas, ...grupos.values()];
}
