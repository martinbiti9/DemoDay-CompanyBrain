#!/usr/bin/env bash
# Setup do Company Brain em banco (Firestore) para rodar logo depois do deploy no AI Studio.
# Uso (no Cloud Shell do projeto, ou em um terminal com o gcloud logado):
#   SERVICE=<nome do serviço no Cloud Run> REGION=<região> bash scripts/setup-company-brain-firestore.sh
# Sem SERVICE e REGION, o script só cria o índice vetorial e mostra os serviços para você escolher.
set -euo pipefail

PROJECT="${PROJECT:-biti9-performevaluationsummary}"
DATABASE="${DATABASE:-ai-studio-demodaycompanybr-1cd09971-7d2c-4084-8010-9933acdbaf45}"
DIM="${DIM:-768}"

echo "Projeto: $PROJECT"
echo "Banco Firestore: $DATABASE"
gcloud config set project "$PROJECT" >/dev/null

echo
echo "1) Índice vetorial da coleção cbTrechos (campo embedding, $DIM dimensões)"
if gcloud firestore indexes composite create \
    --project="$PROJECT" --database="$DATABASE" \
    --collection-group=cbTrechos --query-scope=COLLECTION \
    --field-config=field-path=embedding,vector-config="{\"dimension\":\"$DIM\",\"flat\":\"{}\"}" \
    --async 2>/tmp/cb-indice.err; then
  echo "   Índice pedido. A criação leva alguns minutos."
elif grep -qi "already exists" /tmp/cb-indice.err; then
  echo "   O índice já existe."
else
  cat /tmp/cb-indice.err; exit 1
fi

echo
echo "2) Permissão do serviço do jogo no Firestore"
if [[ -n "${SERVICE:-}" && -n "${REGION:-}" ]]; then
  SA="$(gcloud run services describe "$SERVICE" --region="$REGION" --format='value(spec.template.spec.serviceAccountName)')"
  if [[ -z "$SA" ]]; then
    NUM="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')"
    SA="${NUM}-compute@developer.gserviceaccount.com"
  fi
  echo "   Conta de serviço: $SA"
  gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$SA" --role="roles/datastore.user" --condition=None >/dev/null
  echo "   Papel roles/datastore.user concedido."
else
  echo "   Informe SERVICE e REGION para conceder o acesso. Serviços do projeto:"
  gcloud run services list --project="$PROJECT" --format='table(metadata.name,region,status.url)'
fi

echo
echo "3) Situação dos índices (espere o vetorial ficar READY):"
gcloud firestore indexes composite list --project="$PROJECT" --database="$DATABASE" --format='table(name.basename(),queryScope,state,fields)'
echo
echo "Pronto. Abra o jogo publicado > Admin > Company Brain em banco > Rodar diagnóstico."
