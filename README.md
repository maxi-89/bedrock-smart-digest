# Bedrock Smart Digest

Bot serverless que corre una vez al día, busca noticias en feeds RSS por categoría y envía un email con resúmenes generados por Amazon Bedrock (Claude Haiku).

## Arquitectura

```
EventBridge Scheduler (diario, 12:00 AR)
        │
        ▼
Step Functions
        ├── Map — Lambda Fetcher x4 (paralelo)
        │         RSS → filtra 24hs → deduplica en DynamoDB
        │
        ├── Bedrock Claude Haiku (nativo)
        │         Selecciona top N por categoría, filtra clickbait → devuelve JSON
        │
        └── Lambda Mailer
                  Construye HTML del email → envía por SES
```

Bedrock devuelve JSON estructurado. La Lambda Mailer construye el HTML y envía por SES.

## Estructura

```
config/
├── app-config.ts     ← lee RECIPIENT_EMAIL, SENDER_EMAIL, SCHEDULE_CRON del .env
└── interests.ts      ← categorías, feeds RSS y límite de artículos

lib/
├── bedrock-smart-digest-stack.ts
├── statemachine/
│   └── digest-state-machine.ts
└── lambdas/
    ├── fetcher/
    │   └── index.ts
    └── mailer/
        └── index.ts
```

## Configuración

Copiá `.env.example` → `.env` y completá:

```
RECIPIENT_EMAIL=tu-email@gmail.com
SENDER_EMAIL=tu-email@gmail.com
SCHEDULE_CRON=cron(0 12 * * ? *)   # 12:00 America/Argentina/Buenos_Aires
```

Para agregar o modificar categorías editá `config/interests.ts`. Google News RSS acepta cualquier búsqueda: `?q=tu+tema&hl=es-419&gl=AR`.

## Deploy

### Pre-requisitos

1. **AWS CLI configurado**
   ```bash
   aws configure
   ```

2. **Verificar el email en SES**
   AWS Console → Amazon SES → Identities → **Create identity** → ingresar el email del `.env`
   (en sandbox ambos, sender y recipient, deben estar verificados)

### Comandos

```bash
cp .env.example .env        # configurar variables
npm install

# Solo la primera vez por cuenta/región:
npx cdk bootstrap aws://$(aws sts get-caller-identity --query Account --output text)/us-east-1

npx cdk deploy --region us-east-1
```

> Bedrock está disponible en `us-east-1` y `us-west-2`.

Para ejecutar manualmente sin esperar el scheduler:

```bash
aws stepfunctions start-execution \
  --state-machine-arn $(aws cloudformation describe-stacks \
    --stack-name BedrockSmartDigestStack \
    --query "Stacks[0].Outputs[?OutputKey=='StateMachineArn'].OutputValue" \
    --output text) \
  --region us-east-1
```

Para destruir todos los recursos:

```bash
npx cdk destroy --region us-east-1
```

## Costo estimado

| Servicio | Costo mensual |
|---|---|
| Lambda | ~$0 |
| Step Functions | ~$0 |
| Bedrock Claude Haiku | ~$0.10 |
| DynamoDB | ~$0 |
| SES | ~$0 |
| **Total** | **< $0.15/mes** |
