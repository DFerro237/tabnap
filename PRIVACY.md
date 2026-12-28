# Privacidade

O TabNap não coleta, não envia e não vende dados. Ele não faz nenhuma requisição de rede e não usa código de terceiros.

## Permissões

| Permissão | O que ela permite | Para que o TabNap usa |
|---|---|---|
| `tabs` | Ver o endereço e o título das abas abertas | Comparar o endereço com a lista de sites que nunca dormem e mostrar o site atual na janela |
| `storage` | Guardar dados da extensão no navegador | Salvar a configuração |
| `alarms` | Agendar um aviso | Saber a hora de colocar a próxima aba para dormir |

Na instalação, o TabNap não pede acesso ao conteúdo de nenhum site. Ele não consegue ler o que está escrito nas páginas nem o que você digita.

### Opcional: Retomar vídeos do YouTube

Vem desligada. Ao ligar, o navegador pede duas permissões: `scripting` e acesso a `www.youtube.com`. O texto do pedido é amplo ("ler e alterar seus dados"), mas o TabNap só faz isto, e só no instante em que uma aba do YouTube vai dormir:

1. lê em que segundo o vídeo está, se ele terminou, se é ao vivo e se há um anúncio na tela;
2. anota o segundo no endereço da própria aba, como em `&t=317s`;
3. troca o ícone da aba por uma versão escurecida, embutida na extensão. Ao acordar, a página recarrega e o ícone normal volta.

Nada disso é gravado pela extensão. O endereço com o tempo fica na aba e pode aparecer no histórico do navegador, e o YouTube o recebe quando a aba acorda, como em qualquer link com tempo. Ao desligar a opção, o acesso é devolvido.

## O que fica salvo

- **No disco:** os tempos, as opções e a lista de sites que nunca dormem, inclusive os que você incluir.
- **Só na memória, até fechar o navegador:** para cada aba, um número de identificação, se já foi vista, se está com som, se está dormindo e os horários usados na contagem. Endereços e títulos não são gravados.

Remover a extensão apaga tudo.
