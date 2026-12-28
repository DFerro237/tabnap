# TabNap

**English:** TabNap is a small Chromium extension (Brave, Chrome, Edge) that puts background tabs to sleep within seconds or a few minutes, instead of the hours built-in memory savers usually take. Tabs stay in the tab bar and reload by themselves when you come back. It does not read page content, makes no network requests and has no telemetry. An optional setting, off by default, asks for access to youtube.com so that videos resume where you left off and sleeping YouTube tabs get a dimmed icon. The interface is in Brazilian Portuguese.

---

O TabNap coloca abas em 2º plano para dormir em segundos ou poucos minutos e libera memória, internet e processamento para a aba que você está usando. A aba continua na barra e acorda sozinha quando você volta, por clique ou porque fechou a anterior.

Nasceu para quem abre muitos vídeos do YouTube de uma vez, mas funciona em qualquer site.

![Janela do TabNap nos temas claro e escuro](imagens/janela.png)

## Por que não usar só o economizador do navegador?

No código do Chromium, o nível máximo do Economizador de Memória espera 2 horas com a aba escondida. O TabNap usa o mesmo mecanismo de descarte, com o tempo que você escolher. Os dois podem ficar ligados juntos.

Em um teste com 10 vídeos do YouTube em 2º plano, em um perfil limpo do Brave no Windows 11, a memória do navegador caiu de 2.177 MB para 767 MB. O ganho varia com os sites, a quantidade de abas e o computador.

## Instalação

1. Baixe o projeto em **Code > Download ZIP** e extraia em uma pasta que você não vá apagar.
2. Abra `brave://extensions`, `chrome://extensions` ou `edge://extensions`.
3. Ligue o **Modo do desenvolvedor**.
4. Clique em **Carregar sem compactação** e escolha a pasta `extensao`.

O navegador pode avisar que a extensão lê o histórico de navegação. É o texto padrão da permissão `tabs`, que mostra o endereço das abas abertas. O TabNap só usa isso para reconhecer os sites da sua lista, como explica o [PRIVACY.md](PRIVACY.md).

## Configuração

Clique no ícone do TabNap. Toda mudança vale na hora.

| Opção | Valor inicial | O que faz |
|---|---|---|
| Aba nunca vista dorme em | 10 s | Aba aberta em 2º plano que você ainda não olhou. Conta depois que a página carrega. De 5 a 600 segundos. |
| Aba já vista dorme em | 2 min | Aba que você usou e deixou. De 1 a 120 minutos. |
| Não dormir abas fixadas | ligada | Protege as abas fixadas. |
| Deixar a próxima aba pronta | desligada | Mantém acordada a aba à direita da atual, ou a da esquerda se a atual for a última. Se ela estiver dormindo, é carregada em 2º plano. Abre mais rápido quando você fecha a atual e gasta a memória de uma aba a mais por janela. |
| Retomar vídeos do YouTube | desligada | Guarda o minuto do vídeo antes de a aba dormir e escurece o ícone dela na barra. O navegador pede acesso ao youtube.com quando você liga, e o acesso é devolvido quando você desliga. |
| Nunca dormir neste site | - | Inclui o site atual e os subdomínios na lista de exceções. |
| Dormir as outras abas agora | - | Não espera o tempo, mas respeita as proteções. |

Nunca dormem: a aba ativa de cada janela, as duas metades de uma tela dividida (quando o navegador informa a divisão às extensões), abas com som, PDFs reconhecidos pelo endereço, páginas internas do navegador e os sites da lista. A lista já vem com Google Meet, Microsoft Teams, Zoom, WhatsApp Web, Claude e ChatGPT, e você pode remover qualquer um.

## Limites conhecidos

- **Texto não enviado pode se perder.** O TabNap não lê formulários, então não sabe se você deixou um formulário pela metade. Inclua na lista os sites em que isso importa.
- **Envios de arquivo e tarefas em andamento na página são interrompidos** se a aba dormir. Para sites em que você faz isso, use **Nunca dormir neste site**.
- Câmera, microfone sem som na aba e picture-in-picture pausado também não são percebidos.
- A aba acorda recarregando. No YouTube, ligue **Retomar vídeos do YouTube** para continuar do ponto em que parou; sem isso, o vídeo costuma voltar ao começo. Em outros sites, depende do próprio site.
- Ao recarregar, o YouTube pode exibir anúncio antes de retomar o vídeo. Transmissões ao vivo e Shorts não são retomados.
- O ícone escurecido vale só para o YouTube. O sinal do próprio navegador não aparece em abas que uma extensão põe para dormir, e trocar o ícone em outros sites exigiria acesso a todos eles.
- Com **Deixar a próxima aba pronta**, o navegador pode abrir outra aba ao fechar a atual, por exemplo a que deu origem a ela. Nesse caso, a aba aberta acorda na hora, como as demais.
- Os tempos são aproximados: o navegador pode atrasar os avisos usados na contagem.

## Privacidade

Nada sai do seu computador. Veja [PRIVACY.md](PRIVACY.md).

## Desenvolvimento

JavaScript puro, sem dependências nem etapa de build. Requer Node 22 ou mais novo.

```sh
npm test
NAVEGADOR="/caminho/do/navegador" npm run test:navegador
```

O segundo comando abre um navegador real com perfil temporário e leva pouco mais de 1 minuto. Com `SEM_JANELA=1`, roda sem abrir janela.

## Licença

[MIT](LICENSE)
