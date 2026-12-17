# Folha de palete

Abre o `.inf` do mapa de montagem (OCP Promax) e imprime uma folha por palete, na ordem da `Seq. Item`.

Palete fechado sai num checklist da empilhadeira. Item solto, item sem área e item sem sequência saem da mesa de montagem.

## Usar

Abra `index.html` no navegador (dois cliques, ou um servidor estático na pasta). Solte o arquivo `.inf`, escolha o modo e imprima. No diálogo, desmarque cabeçalho e rodapé.

Modos:

- **Montagem** — uma folha por palete misto, quantidade em destaque, sequência de empilhar.
- **Por área** — um passe em cada corredor (descartável, retornável, MKT), com o palete de destino em cada linha.
- **Fechados** — palete homogêneo, só puxar.
- **Soltos** — o que o mapa mandou como não palletizado. `un` é peça, não caixa.
- **Exceções** — sem área de separação ou sem sequência, para o supervisor olhar antes de liberar.
- **Pacote** — capa do caminhão, exceções, fechados, montagem e soltos, mapa por mapa.

A placa que aparece em dois mapas continua separada. O número do mapa vai em toda folha.
