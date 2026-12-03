import React from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient.js';
import { useAuth } from '../lib/auth.jsx';
import { hojeLocal, dataCurta, addDias } from '../lib/dateUtils.js';
import { formatCurrency } from '../lib/proposalCalculations.js';
import { situacaoParcela, contratoNumeroLabel, linkWhatsapp } from '../lib/recebimentos.js';
import {
  buscarTarefas, contextoTarefa, agruparRepetidas, resumoDocumento, resumoContato,
} from '../lib/tarefaContexto.js';
import { ParcelaItem, buscarParcelas } from '../components/recebimentos/ParcelaItem.jsx';
import { AvisoPagamento } from '../components/recebimentos/AvisoPagamento.jsx';
import { Card } from '../design-system/components/surfaces/Card.jsx';
import { Button } from '../design-system/components/buttons/Button.jsx';
import { Alert } from '../design-system/components/feedback/Alert.jsx';
import { Badge } from '../design-system/components/feedback/Badge.jsx';

const LIMITE = 5;
const EVENTO_ABERTO = ['agendado', 'confirmado', 'reagendado'];
const TAREFA_ABERTA = ['pendente', 'em_andamento', 'aguardando_terceiros'];
const TIPO_EVENTO = { vistoria: 'Vistoria', reuniao: 'Reunião', outro: 'Compromisso' };
const TIPO_TAREFA = {
  proposta_enviada_followup: 'Follow-up de proposta',
  contrato_aguardando_assinatura: 'Cobrar assinatura',
};
const ADIAR_DIAS = 3;

// Seções da lista, na ordem de urgência.
const SECOES = [
  { ordem: 0, titulo: 'Atrasado' },
  { ordem: 1, titulo: 'Hoje' },
  { ordem: 2, titulo: 'Próximos 7 dias' },
  { ordem: 3, titulo: 'Contratos' },
];

// Data local (AAAA-MM-DD) de um timestamp — o banco guarda em UTC.
const diaLocal = (iso) => new Date(iso).toLocaleDateString('en-CA');
const horaLocal = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const diasEntre = (de, ate) => Math.round((new Date(`${ate}T00:00:00Z`) - new Date(`${de}T00:00:00Z`)) / 86400000);

function quando(dia, hoje, hora) {
  if (dia < hoje) {
    const d = diasEntre(dia, hoje);
    return { texto: `Atrasada há ${d} ${d === 1 ? 'dia' : 'dias'} (era para ${dataCurta(dia)})`, atrasado: true };
  }
  if (dia === hoje) return { texto: hora ? `Hoje, ${hora}` : 'Hoje', atrasado: false };
  if (dia === addDias(hoje, 1)) return { texto: hora ? `Amanhã, ${hora}` : 'Amanhã', atrasado: false };
  return { texto: `${dataCurta(dia)}${hora ? `, ${hora}` : ''}`, atrasado: false };
}

const linha = { padding: 'var(--bd-space-4) 0', borderBottom: '1px solid var(--bd-border-subtle)' };
const textoFraco = { fontSize: 14, color: 'var(--bd-text-muted)' };

/** Linha de pendência que não é parcela: título, detalhe, prazo e botões. */
function Acao({ titulo, detalhe, prazo, atrasado, children }) {
  return (
    <div className="bd-u-flex bd-u-items-center bd-u-justify-between bd-u-gap-4" style={{ ...linha, flexWrap: 'wrap' }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 16, color: 'var(--bd-text-strong)' }}>{titulo}</div>
        {detalhe && <div style={textoFraco}>{detalhe}</div>}
        <div style={{ fontSize: 14, marginTop: 2, color: atrasado ? 'var(--bd-danger-500)' : 'var(--bd-text-muted)' }}>{prazo}</div>
      </div>
      <div className="bd-u-flex bd-u-gap-3" style={{ flexWrap: 'wrap' }}>{children}</div>
    </div>
  );
}

/**
 * Uma tarefa com tudo o que é preciso para agir sem abrir outra tela:
 * com quem falar, sobre qual proposta/contrato, quanto vale, o que dizer.
 */
function TarefaItem({ tarefa, hoje, onConcluir, onAdiar }) {
  const ctx = contextoTarefa(tarefa);
  const q = quando(diaLocal(tarefa.prazo), hoje);
  const tipo = TIPO_TAREFA[tarefa.origem_automacao];
  const titulo = tipo
    ? `${tipo} · ${ctx.nomeCliente || ctx.documento?.rotulo || 'cliente não identificado'}`
    : `${tarefa.titulo}${ctx.nomeCliente ? ` · ${ctx.nomeCliente}` : ''}`;
  const contato = resumoContato(ctx);
  const repetidas = tarefa.ids?.length ?? 1;
  const podeChamar = Boolean(ctx.telefone) || Boolean(tipo);

  return (
    <div style={linha}>
      <div className="bd-u-flex bd-u-justify-between bd-u-gap-4" style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0, flex: '1 1 320px' }}>
          <div style={{ fontWeight: 700, fontSize: 16, color: 'var(--bd-text-strong)' }}>{titulo}</div>

          {ctx.documento && (
            <div className="bd-u-flex bd-u-items-center bd-u-gap-2" style={{ ...textoFraco, color: 'var(--bd-text-body)', marginTop: 2, flexWrap: 'wrap' }}>
              <Link to={ctx.documento.link}>{resumoDocumento(ctx.documento)}</Link>
              <Badge tone="neutral">{ctx.documento.statusLabel}</Badge>
            </div>
          )}

          <div style={{ ...textoFraco, marginTop: 2 }}>
            {contato ? <>Falar com <strong style={{ color: 'var(--bd-text-body)' }}>{contato}</strong></> : 'Sem contato no cadastro do cliente'}
          </div>

          {ctx.orientacao && !ctx.jaResolvida && <div style={{ ...textoFraco, marginTop: 2 }}>{ctx.orientacao}</div>}

          <div style={{ fontSize: 14, marginTop: 4, color: q.atrasado ? 'var(--bd-danger-500)' : 'var(--bd-text-muted)' }}>
            {q.texto}
            {repetidas > 1 && ` · lembrete repetido ${repetidas}×, concluir resolve todos`}
          </div>

          {ctx.jaResolvida && <div style={{ marginTop: 'var(--bd-space-3)' }}><Alert tone="info">{ctx.jaResolvida}</Alert></div>}
        </div>

        <div className="bd-u-flex bd-u-gap-2" style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {podeChamar && !ctx.jaResolvida && (
            <Button size="sm" variant="outline" as="a" href={linkWhatsapp(ctx.telefone, ctx.mensagemWhatsapp)} target="_blank" rel="noreferrer"
              title={ctx.telefone ? 'Abre o WhatsApp com a mensagem pronta' : 'Sem WhatsApp no cadastro: escolha o contato ao abrir'}>
              Chamar no WhatsApp
            </Button>
          )}
          <Button size="sm" onClick={() => onConcluir(tarefa, titulo)}>Concluir</Button>
          {!ctx.jaResolvida && <Button size="sm" variant="ghost" onClick={() => onAdiar(tarefa, titulo)}>Adiar {ADIAR_DIAS} dias</Button>}
          {!ctx.documento && <Button size="sm" variant="ghost" as={Link} to={`/tarefas/${tarefa.id}`}>Abrir tarefa</Button>}
        </div>
      </div>
    </div>
  );
}

export default function Inicio() {
  const { profile } = useAuth();
  const [dados, setDados] = React.useState(null);
  const [verTodas, setVerTodas] = React.useState(false);
  const [refresh, setRefresh] = React.useState(0);
  const [aviso, setAviso] = React.useState(null);
  const [avisoTarefa, setAvisoTarefa] = React.useState(null);
  const hoje = hojeLocal();
  const daquiUmaSemana = addDias(hoje, 7);

  React.useEffect(() => {
    const ate = new Date(`${daquiUmaSemana}T23:59:59`).toISOString();
    Promise.all([
      buscarParcelas((sel) => supabase.from('receivables').select(sel).is('cancelado_em', null).lte('vencimento', daquiUmaSemana).order('vencimento')),
      supabase.from('calendar_events').select('id, titulo, tipo, data_inicio, status, local, clients(nome)')
        // Só os últimos 14 dias: compromisso esquecido há meses não deve lotar o topo da lista.
        .in('status', EVENTO_ABERTO).gte('data_inicio', new Date(`${addDias(hoje, -14)}T00:00:00`).toISOString())
        .lte('data_inicio', ate).order('data_inicio'),
      buscarTarefas((sel) => supabase.from('tasks').select(sel).is('deleted_at', null)
        .in('status', TAREFA_ABERTA).lte('prazo', new Date(`${hoje}T23:59:59`).toISOString()).order('prazo')),
      supabase.from('contracts').select('id, numero, data_inicio, data_termino, status, contratante_nome, clients(nome)')
        .is('deleted_at', null).in('status', ['aguardando_assinatura', 'assinado', 'ativo', 'proximo_vencimento']),
    ]).then(([parcelas, eventos, tarefas, contratos]) => setDados({
      // Uma tabela que ainda não existe (migration não rodada) só deixa aquela parte vazia.
      parcelas: parcelas.data ?? [], eventos: eventos.data ?? [], tarefas: tarefas.data ?? [], contratos: contratos.data ?? [],
      erro: [parcelas, eventos, tarefas, contratos].some((r) => r.error),
    }));
  }, [hoje, daquiUmaSemana, refresh]);

  if (!dados) return <p style={textoFraco} role="status">Carregando as pendências…</p>;
  const recarregar = () => setRefresh((n) => n + 1);

  async function marcarRealizado(evento) {
    await supabase.from('calendar_events').update({ status: 'realizado' }).eq('id', evento.id);
    recarregar();
  }

  // Concluir e adiar podem ser desfeitos pelo aviso no topo: um clique errado não perde a tarefa.
  async function alterarTarefas(tarefa, campos, mensagem) {
    const ids = tarefa.ids ?? [tarefa.id];
    // Desfazer devolve só o que mudou.
    const antes = Object.fromEntries(Object.keys(campos).map((k) => [k, tarefa[k] ?? null]));
    const { error } = await supabase.from('tasks').update(campos).in('id', ids);
    if (error) { setAvisoTarefa({ erro: true, mensagem: 'Não foi possível salvar. Tente de novo.' }); return; }
    setAvisoTarefa({
      mensagem,
      desfazer: async () => {
        await supabase.from('tasks').update(antes).in('id', ids);
        setAvisoTarefa(null);
        recarregar();
      },
    });
    recarregar();
  }
  const concluirTarefa = (t, titulo) => alterarTarefas(t,
    { status: 'concluida', concluida_em: new Date().toISOString() }, `Concluída: ${titulo}.`);
  const adiarTarefa = (t, titulo) => {
    const novoDia = addDias(hoje, ADIAR_DIAS);
    return alterarTarefas(t, { prazo: new Date(`${novoDia}T09:00:00`).toISOString() }, `Adiada para ${dataCurta(novoDia)}: ${titulo}.`);
  };

  // Cada item: ordem (seção) e data, para ordenar por urgência.
  const itens = [];
  const contagem = { vencidos: 0, aVencer: 0, compromissos: 0, tarefasAtrasadas: 0, tarefasHoje: 0, contratos: 0 };

  for (const p of dados.parcelas) {
    const s = situacaoParcela(p, hoje);
    if (s.status !== 'vencido' && s.status !== 'a_vencer') continue;
    if (s.status === 'a_vencer' && p.vencimento > daquiUmaSemana) continue;
    if (s.status === 'vencido') contagem.vencidos += 1; else contagem.aVencer += 1;
    itens.push({
      chave: `p-${p.id}`, ordem: s.status === 'vencido' ? 0 : p.vencimento === hoje ? 1 : 2, data: p.vencimento,
      node: <ParcelaItem key={`p-${p.id}`} parcela={p} hoje={hoje} compacto destaque onChanged={recarregar} onAviso={setAviso} />,
    });
  }

  for (const ev of dados.eventos) {
    const dia = diaLocal(ev.data_inicio);
    if (dia > daquiUmaSemana) continue;
    contagem.compromissos += 1;
    const q = quando(dia, hoje, horaLocal(ev.data_inicio));
    const tipo = TIPO_EVENTO[ev.tipo] ?? 'Compromisso';
    const detalhe = [ev.clients?.nome ? ev.titulo : null, ev.local].filter(Boolean).join(' · ');
    itens.push({
      chave: `e-${ev.id}`, ordem: dia < hoje ? 0 : dia === hoje ? 1 : 2, data: dia,
      node: (
        <Acao key={`e-${ev.id}`} titulo={`${tipo} · ${ev.clients?.nome ?? ev.titulo}`} detalhe={detalhe || null}
          prazo={q.atrasado ? `${q.texto.replace('Atrasada', 'Passou')} — ainda não foi marcada como realizada` : q.texto} atrasado={q.atrasado}>
          {dia <= hoje && <Button size="sm" onClick={() => marcarRealizado(ev)}>Marcar como realizada</Button>}
          <Button size="sm" variant="outline" as={Link} to={`/calendario/${ev.id}`}>Ver na agenda</Button>
        </Acao>
      ),
    });
  }

  const contratosComTarefa = new Set();
  for (const t of agruparRepetidas(dados.tarefas)) {
    const dia = diaLocal(t.prazo);
    if (dia < hoje) contagem.tarefasAtrasadas += 1; else contagem.tarefasHoje += 1;
    if (t.contract_id) contratosComTarefa.add(t.contract_id);
    itens.push({
      chave: `t-${t.id}`, ordem: dia < hoje ? 0 : 1, data: dia,
      node: <TarefaItem key={`t-${t.id}`} tarefa={t} hoje={hoje} onConcluir={concluirTarefa} onAdiar={adiarTarefa} />,
    });
  }

  const limiteVigencia = addDias(hoje, 30);
  for (const c of dados.contratos) {
    const nome = c.clients?.nome ?? c.contratante_nome;
    if (c.status === 'aguardando_assinatura') {
      // Já existe a tarefa "Cobrar assinatura" deste contrato na lista: não repete.
      if (contratosComTarefa.has(c.id)) continue;
      contagem.contratos += 1;
      itens.push({
        chave: `ca-${c.id}`, ordem: 3, data: c.data_inicio ?? '',
        node: (
          <Acao key={`ca-${c.id}`} titulo={`Contrato a assinar · ${nome}`} detalhe={contratoNumeroLabel(c)} prazo="Aguardando assinatura do cliente">
            <Button size="sm" variant="outline" as={Link} to={`/contratos/${c.id}`}>Abrir contrato</Button>
          </Acao>
        ),
      });
    } else if (c.data_termino && c.data_termino <= limiteVigencia) {
      contagem.contratos += 1;
      const venceu = c.data_termino < hoje;
      itens.push({
        chave: `cv-${c.id}`, ordem: 3, data: c.data_termino,
        node: (
          <Acao key={`cv-${c.id}`} titulo={`Contrato a renovar · ${nome}`} detalhe={contratoNumeroLabel(c)}
            prazo={venceu ? `Vigência terminou em ${dataCurta(c.data_termino)}` : `Vigência termina em ${dataCurta(c.data_termino)}`} atrasado={venceu}>
            <Button size="sm" variant="outline" as={Link} to={`/contratos/${c.id}`}>Ver contrato</Button>
          </Acao>
        ),
      });
    }
  }

  itens.sort((a, b) => a.ordem - b.ordem || a.data.localeCompare(b.data));
  const visiveis = verTodas ? itens : itens.slice(0, LIMITE);
  const totalVencido = dados.parcelas.reduce((s, p) => {
    const x = situacaoParcela(p, hoje);
    return x.status === 'vencido' ? s + x.saldo : s;
  }, 0);

  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const resumo = [
    contagem.vencidos && `${plural(contagem.vencidos, 'pagamento vencido', 'pagamentos vencidos')} (${formatCurrency(totalVencido)})`,
    contagem.aVencer && `${contagem.aVencer} a vencer nos próximos 7 dias`,
    contagem.compromissos && plural(contagem.compromissos, 'compromisso', 'compromissos'),
    contagem.tarefasAtrasadas && plural(contagem.tarefasAtrasadas, 'tarefa atrasada', 'tarefas atrasadas'),
    contagem.tarefasHoje && `${plural(contagem.tarefasHoje, 'tarefa', 'tarefas')} para hoje`,
    contagem.contratos && `${plural(contagem.contratos, 'contrato', 'contratos')} pedindo atenção`,
  ].filter(Boolean);

  const primeiroNome = (profile?.displayName ?? '').split(' ')[0];
  // E-mail no lugar do nome ("Olá, fulano@gmail.com") fica estranho: sem nome de verdade, não cumprimenta pelo nome.
  const saudacao = primeiroNome && !primeiroNome.includes('@') ? `Olá, ${primeiroNome}. ` : '';
  const dataExtenso = new Date(`${hoje}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const dataHoje = dataExtenso.charAt(0).toUpperCase() + dataExtenso.slice(1);

  return (
    <div className="bd-u-flex-col bd-u-gap-5" style={{ maxWidth: 960 }}>
      <div>
        <div style={{ fontSize: 15, color: 'var(--bd-text-muted)' }}>{dataHoje}</div>
        <h1 style={{ fontSize: 26, marginTop: 2 }}>{saudacao}O que precisa ser feito hoje?</h1>
        {resumo.length > 0 && <p style={{ fontSize: 16, color: 'var(--bd-text-body)', marginTop: 6 }}>{resumo.join(' · ')}</p>}
      </div>

      <AvisoPagamento aviso={aviso} onFechar={() => setAviso(null)} />

      {avisoTarefa && (
        <div className="bd-u-flex bd-u-items-center bd-u-gap-3" style={{ flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 260 }}><Alert tone={avisoTarefa.erro ? 'danger' : 'success'}>{avisoTarefa.mensagem}</Alert></div>
          {avisoTarefa.desfazer && <Button variant="outline" onClick={avisoTarefa.desfazer}>Desfazer</Button>}
          <Button variant="ghost" onClick={() => setAvisoTarefa(null)}>Fechar</Button>
        </div>
      )}

      {dados.erro && (
        <Alert tone="warning">Uma parte das informações não pôde ser carregada. Atualize a página; se continuar, avise o suporte.</Alert>
      )}

      {itens.length === 0 ? (
        <Card padding="lg">
          <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--bd-text-strong)' }}>Tudo em dia.</div>
          <p style={{ marginTop: 4, color: 'var(--bd-text-muted)' }}>
            Nenhum pagamento vencido, compromisso ou tarefa para hoje.
          </p>
        </Card>
      ) : (
        SECOES.map((secao) => {
          const daSecao = visiveis.filter((it) => it.ordem === secao.ordem);
          if (daSecao.length === 0) return null;
          const total = itens.filter((it) => it.ordem === secao.ordem).length;
          const id = `secao-${secao.ordem}`;
          return (
            <section key={secao.ordem} aria-labelledby={id}>
              <h2 id={id} style={{ fontSize: 15, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em', marginTop: 'var(--bd-space-3)', marginBottom: 'var(--bd-space-2)',
                color: secao.ordem === 0 ? 'var(--bd-danger-500)' : 'var(--bd-text-muted)' }}>
                {secao.titulo} ({total})
              </h2>
              <Card>
                <div style={{ marginTop: 'calc(-1 * var(--bd-space-4))', marginBottom: 'calc(-1 * var(--bd-space-4))' }}>
                  {daSecao.map((it) => it.node)}
                </div>
              </Card>
            </section>
          );
        })
      )}

      {itens.length > LIMITE && (
        <div>
          <Button variant="outline" onClick={() => setVerTodas((v) => !v)} aria-expanded={verTodas}>
            {verTodas ? 'Mostrar só as 5 mais urgentes' : `Ver todas as ${itens.length} pendências`}
          </Button>
        </div>
      )}

      <div className="bd-u-flex bd-u-gap-3" style={{ flexWrap: 'wrap', marginTop: 'var(--bd-space-2)' }}>
        <Button variant="ghost" as={Link} to="/recebimentos">Ver todos os recebimentos</Button>
        <Button variant="ghost" as={Link} to="/tarefas/lista">Ver todas as tarefas</Button>
        <Button variant="ghost" as={Link} to="/calendario">Abrir agenda</Button>
        <Button variant="ghost" as={Link} to="/relatorios">Ver relatórios</Button>
      </div>
    </div>
  );
}
