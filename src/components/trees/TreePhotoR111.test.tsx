import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TreePhoto } from './TreePhoto';
import { CreditoImagem } from './CreditoImagem';
import type { ImagemArvore } from '../../types/tree';

const mocks = vi.hoisted(() => ({ useCreditoReserva: vi.fn() }));
vi.mock('../../hooks/useCreditoReserva', () => ({ useCreditoReserva: mocks.useCreditoReserva }));

const BASE = 'https://api.exemplo/storage/v1/object/public/tree-images/r111';

function imagem(over: Partial<ImagemArvore> = {}): ImagemArvore {
  return {
    tipo_visual: 'principal_R107',
    rotulo: 'Fotografia da árvore / copa',
    autor: 'Denis A. C. Conrado',
    licenca: 'CC BY-SA 4.0',
    licenca_url: 'https://creativecommons.org/licenses/by-sa/4.0',
    fonte_url: 'https://commons.wikimedia.org/wiki/File:Licania_tomentosa.JPG',
    credito: 'Foto: Denis A. C. Conrado — CC BY-SA 4.0',
    url_original: `${BASE}/original/001.jpg`,
    url_web: `${BASE}/web/001.jpg`,
    url_reserva: null,
    ...over,
  };
}

describe('TreePhoto com imagem R111', () => {
  it('shows a tree photo without a nature label', () => {
    const img = imagem();
    render(<TreePhoto foto={img.url_web} imagem={img} alt="Oiti" />);

    expect(screen.getByRole('img', { name: 'Oiti' })).toHaveAttribute('src', img.url_web);
    expect(screen.queryByText('Fotografia da árvore / copa')).not.toBeInTheDocument();
  });

  it('fills the card with a blurred copy of the same image behind the uncropped photo', () => {
    const img = imagem();
    const { container } = render(<TreePhoto foto={img.url_web} imagem={img} alt="Oiti" lazy />);

    const fundo = container.querySelector('img[data-fundo-desfocado]') as HTMLImageElement;
    expect(fundo).toHaveAttribute('src', img.url_web);
    expect(fundo).toHaveAttribute('alt', '');
    expect(fundo).toHaveAttribute('aria-hidden', 'true');
    expect(fundo).toHaveAttribute('loading', 'lazy');
    expect(fundo).toHaveClass('object-cover', 'blur-xl');
    expect(screen.getByRole('img', { name: 'Oiti' })).toHaveClass('object-contain');
    expect(screen.getAllByRole('img')).toHaveLength(1);
  });

  it('switches the blurred background to the reserve image too', () => {
    const img = imagem({ url_reserva: `${BASE}/web/secundarias/001.jpg` });
    const { container } = render(<TreePhoto foto={img.url_web} imagem={img} alt="Oiti" />);

    fireEvent.error(screen.getByRole('img', { name: 'Oiti' }));
    expect(container.querySelector('img[data-fundo-desfocado]')).toHaveAttribute('src', img.url_reserva);
  });

  it('labels an illustration as not a photograph', () => {
    const img = imagem({ tipo_visual: 'ilustracao_especie', rotulo: 'Ilustração orientativa — não é fotografia' });
    render(<TreePhoto foto={img.url_web} imagem={img} alt="Canela amarela" />);

    expect(screen.getByText('Ilustração orientativa — não é fotografia')).toBeInTheDocument();
  });

  it('uses a short label with the full one for screen readers in cards', () => {
    const img = imagem({ tipo_visual: 'imagem_botanica_apoio', rotulo: 'Imagem botânica de apoio — não representa a árvore inteira' });
    render(<TreePhoto foto={img.url_web} imagem={img} alt="Araçarana" rotulo="curto" />);

    const chip = screen.getByText('Apoio botânico');
    expect(chip).toHaveAttribute('title', 'Imagem botânica de apoio — não representa a árvore inteira');
    expect(chip).toHaveTextContent(': Imagem botânica de apoio — não representa a árvore inteira');
  });

  it('falls back to the reserve image and then to the generic drawing, never a broken image', () => {
    const img = imagem({
      tipo_visual: 'imagem_botanica_apoio',
      rotulo: 'Imagem botânica de apoio — ramos e folhas',
      url_web: `${BASE}/web/commons/Esenbeckia_leiocarpa.jpg`,
      url_reserva: `${BASE}/web/secundarias/142.jpg`,
    });
    render(<TreePhoto foto={img.url_web} imagem={img} alt="Guarantã" />);

    fireEvent.error(screen.getByRole('img', { name: 'Guarantã' }));
    expect(screen.getByRole('img', { name: 'Guarantã' })).toHaveAttribute('src', img.url_reserva);
    expect(screen.queryByText('Imagem botânica de apoio — ramos e folhas')).not.toBeInTheDocument();

    fireEvent.error(screen.getByRole('img', { name: 'Guarantã' }));
    expect(screen.queryByRole('img', { name: 'Guarantã' })).not.toBeInTheDocument();
    expect(screen.getByText('Imagem ilustrativa — espécie sem foto')).toBeInTheDocument();
  });

  it('ignores the R111 metadata when the admin replaced the photo', () => {
    const img = imagem({ tipo_visual: 'ilustracao_especie', rotulo: 'Ilustração orientativa — não é fotografia' });
    render(<TreePhoto foto="https://outra/foto-nova.jpg" imagem={img} alt="Canela" />);

    expect(screen.getByRole('img', { name: 'Canela' })).toHaveAttribute('src', 'https://outra/foto-nova.jpg');
    expect(screen.queryByText('Ilustração orientativa — não é fotografia')).not.toBeInTheDocument();
  });
});

describe('CreditoImagem', () => {
  it('credits author, license and source with links and declares the resized copy', () => {
    const img = imagem();
    render(<CreditoImagem foto={img.url_web} imagem={img} />);

    const credito = screen.getByTestId('credito-imagem');
    expect(credito).toHaveTextContent('Foto: Denis A. C. Conrado');
    expect(screen.getByRole('link', { name: 'CC BY-SA 4.0' })).toHaveAttribute('href', img.licenca_url);
    expect(screen.getByRole('link', { name: 'Fonte' })).toHaveAttribute('href', img.fonte_url);
    expect(credito).toHaveTextContent('cópia redimensionada para exibição');
    expect(screen.getByRole('link', { name: 'original' })).toHaveAttribute('href', img.url_original);
  });

  it('does not claim a resize when the displayed copy is the original file', () => {
    const img = imagem({ sha256_original: 'a'.repeat(64), sha256_web: 'a'.repeat(64) });
    render(<CreditoImagem foto={img.url_web} imagem={img} />);

    expect(screen.getByTestId('credito-imagem')).not.toHaveTextContent('redimensionada');
    expect(screen.getByRole('link', { name: 'arquivo original' })).toHaveAttribute('href', img.url_original);
  });

  it('uses the project credit for an illustration without author', () => {
    const img = imagem({
      tipo_visual: 'ilustracao_especie',
      autor: null,
      credito: 'Ilustração digital gerada para Plantei Certo (2026), não fotográfica',
      licenca: 'Arte gerada para o projeto; não corresponde a fotografia',
      licenca_url: null,
    });
    render(<CreditoImagem foto={img.url_web} imagem={img} />);

    expect(screen.getByTestId('credito-imagem')).toHaveTextContent('Ilustração digital gerada para Plantei Certo (2026)');
    expect(screen.getByRole('link', { name: 'Referência botânica' })).toBeInTheDocument();
  });

  it('renders nothing without current R111 metadata', () => {
    const { container } = render(<CreditoImagem foto="https://outra/foto.jpg" imagem={imagem()} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('imagem de reserva: crédito da obra exibida (Bugbot, PR #3)', () => {
  const comReserva = () => imagem({
    tipo_visual: 'imagem_botanica_apoio',
    rotulo: 'Imagem botânica de apoio — ramos e folhas',
    autor: 'Autor da principal',
    credito: 'Foto: Autor da principal — CC BY-SA 4.0',
    url_web: `${BASE}/web/commons/Esenbeckia_leiocarpa.jpg`,
    url_reserva: `${BASE}/web/secundarias/142.jpg`,
  });

  const creditoNaFoto = (img: ImagemArvore) => (
    <TreePhoto
      foto={img.url_web}
      imagem={img}
      alt="Guarantã"
      legenda={({ usandoReserva }) => <CreditoImagem foto={img.url_web} imagem={img} usandoReserva={usandoReserva} />}
    />
  );
  const creditoReserva = {
    carregando: false,
    credito: {
      autor: 'João Medeiros', credito: null, licenca: 'CC BY 2.0', licenca_url: null, fonte_url: null,
      url_original: `${BASE}/original/secundarias/142.jpg`, url_web: `${BASE}/web/secundarias/142.jpg`,
    },
  };

  it('shows the credit of the image actually on screen, switching to the reserve when the primary fails', () => {
    mocks.useCreditoReserva.mockReturnValue(creditoReserva);
    const img = comReserva();
    render(creditoNaFoto(img));

    expect(screen.getByTestId('credito-imagem')).toHaveTextContent('Autor da principal');
    fireEvent.error(screen.getByRole('img', { name: 'Guarantã' }));
    expect(screen.getByTestId('credito-imagem')).toHaveTextContent('Foto: João Medeiros');
    expect(screen.getByTestId('credito-imagem')).not.toHaveTextContent('Autor da principal');
  });

  it('keeps the reserve credit when the same species is refreshed with a new object (same URLs)', () => {
    mocks.useCreditoReserva.mockReturnValue(creditoReserva);
    const img = comReserva();
    const { rerender } = render(creditoNaFoto(img));
    fireEvent.error(screen.getByRole('img', { name: 'Guarantã' }));

    rerender(creditoNaFoto({ ...img }));
    expect(screen.getByRole('img', { name: 'Guarantã' })).toHaveAttribute('src', img.url_reserva);
    expect(screen.getByTestId('credito-imagem')).toHaveTextContent('Foto: João Medeiros');
  });

  it('starts with the primary credit when the sheet is opened again (new mount)', () => {
    mocks.useCreditoReserva.mockReturnValue(creditoReserva);
    const img = comReserva();
    const primeira = render(creditoNaFoto(img));
    fireEvent.error(screen.getByRole('img', { name: 'Guarantã' }));
    primeira.unmount();

    render(creditoNaFoto(img));
    expect(screen.getByTestId('credito-imagem')).toHaveTextContent('Autor da principal');
  });

  it('shows no credit when only the generic drawing is left', () => {
    const img = comReserva();
    render(creditoNaFoto(img));
    fireEvent.error(screen.getByRole('img', { name: 'Guarantã' }));
    fireEvent.error(screen.getByRole('img', { name: 'Guarantã' }));
    expect(screen.queryByTestId('credito-imagem')).not.toBeInTheDocument();
  });

  it('credits the reserve image, not the primary one, while the reserve is shown', () => {
    mocks.useCreditoReserva.mockReturnValue({
      carregando: false,
      credito: {
        autor: 'João Medeiros',
        credito: 'Foto: João Medeiros — CC BY 2.0',
        licenca: 'CC BY 2.0',
        licenca_url: 'https://creativecommons.org/licenses/by/2.0',
        fonte_url: 'https://commons.wikimedia.org/wiki/File:Esenbeckia.jpg',
        url_original: `${BASE}/original/secundarias/142.jpg`,
        url_web: `${BASE}/web/secundarias/142.jpg`,
      },
    });
    const img = comReserva();
    render(<CreditoImagem foto={img.url_web} imagem={img} usandoReserva />);

    const credito = screen.getByTestId('credito-imagem');
    expect(mocks.useCreditoReserva).toHaveBeenCalledWith(img.url_reserva);
    expect(credito).toHaveTextContent('Imagem de reserva');
    expect(credito).toHaveTextContent('Foto: João Medeiros');
    expect(credito).not.toHaveTextContent('Autor da principal');
    expect(screen.getByRole('link', { name: 'CC BY 2.0' })).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/2.0');
  });

  it('links the reserve file when its credit cannot be found, never the primary credit', () => {
    mocks.useCreditoReserva.mockReturnValue({ carregando: false, credito: null });
    const img = comReserva();
    render(<CreditoImagem foto={img.url_web} imagem={img} usandoReserva />);

    expect(screen.getByTestId('credito-imagem')).not.toHaveTextContent('Autor da principal');
    expect(screen.getByRole('link', { name: 'arquivo' })).toHaveAttribute('href', img.url_reserva);
  });
});
