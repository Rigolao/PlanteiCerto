import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ProvenanceBadge } from './ProvenanceBadge';
import type { ProvenanceRecord } from '../../types/provenance';

function record(overrides: Partial<ProvenanceRecord> = {}): ProvenanceRecord {
  return {
    campo: 'tolerancia_compactacao_solo_1a5',
    variavel: null,
    idade_anos: null,
    unidade: 'escala 1–5',
    min_operacional: null,
    max_operacional: null,
    origem: 'estimated',
    confianca: null,
    metodo: null,
    fonte: null,
    observacao: null,
    valor_alterado_em: null,
    ...overrides,
  };
}

describe('ProvenanceBadge com proveniência R107', () => {
  it('does not present a pending documentary link as plain "Publicado" and explains it on "Ver detalhes"', async () => {
    render(
      <ProvenanceBadge
        record={record({
          campo: 'altura_20a_m',
          origem: 'published_table',
          estado: 'publicado_vinculo_documental_pendente',
          classe: 'published_table',
        })}
      />,
    );
    expect(screen.getByText('Publicado — vínculo documental pendente')).toBeInTheDocument();
    expect(screen.queryByText('Publicado')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Ver detalhes' }));
    expect(screen.getByText('O que isso significa')).toBeInTheDocument();
    expect(screen.getByText(/referência exata deste valor ainda não foi ligada/)).toBeInTheDocument();
  });

  it('names a legacy value without specific validation', () => {
    render(<ProvenanceBadge record={record({ origem: 'cadastro_legado', estado: 'legado_sem_validacao_especifica', classe: 'cadastro_legado' })} />);
    expect(screen.getByText('Legado não validado')).toBeInTheDocument();
  });

  it('shows state, class, location, qualification, limits and app guidance on "Ver detalhes"', async () => {
    render(
      <ProvenanceBadge
        record={record({
          origem: 'estimated_ordinal_from_published_greenhouse_experiment',
          estado: 'estimativa_contextual_com_evidencia_publicada_R107',
          classe: 'estimated_ordinal_from_published_greenhouse_experiment',
          fonte: 'Oliveira (2021) https://ufr.edu.br/x.pdf',
          localizador: 'resumo e p. 50 (Conclusão)',
          qualificador: 'Plântulas em casa de vegetação; Latossolo',
          limite: 'Não indica tolerância em solos urbanos muito adensados.',
          acao_app: 'Exibir alcance juvenil/local.',
          confianca: 'moderada_contextual',
        })}
      />,
    );

    expect(screen.getByText('Estimado')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ver detalhes' }));
    expect(screen.getByText('Estimativa contextual a partir de evidência publicada')).toBeInTheDocument();
    expect(screen.getByText('estimated_ordinal_from_published_greenhouse_experiment')).toBeInTheDocument();
    expect(screen.getByText('resumo e p. 50 (Conclusão)')).toBeInTheDocument();
    expect(screen.getByText('Plântulas em casa de vegetação; Latossolo')).toBeInTheDocument();
    expect(screen.getByText('Não indica tolerância em solos urbanos muito adensados.')).toBeInTheDocument();
    expect(screen.getByText('Exibir alcance juvenil/local.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'https://ufr.edu.br/x.pdf' })).toBeInTheDocument();
  });

  it('keeps the full rubric label for R107 rubric grades', () => {
    render(<ProvenanceBadge record={record({ origem: 'estimated_rubric', estado: 'estimativa_ou_cenario', classe: 'estimated_rubric', confianca: 'baixa' })} />);
    expect(screen.getByText('Estimado (rubrica)')).toBeInTheDocument();
    expect(screen.getByText('confiança baixa')).toBeInTheDocument();
  });

  it('shows the app guidance of a NULL value without a seal chip', async () => {
    render(
      <ProvenanceBadge
        record={record({ origem: 'sem_dado', estado: 'sem_dado_admissivel', classe: 'sem_dado', acao_app: 'Mostrar evidência insuficiente — confirmar adequação do local.' })}
      />,
    );
    expect(screen.queryByText('Não avaliado')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ver detalhes' }));
    expect(screen.getByText('Mostrar evidência insuficiente — confirmar adequação do local.')).toBeInTheDocument();
  });
});
