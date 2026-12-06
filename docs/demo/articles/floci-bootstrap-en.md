I ran a CDK stack on Floci with an SQS queue and a DynamoDB table.
My local bootstrap used a custom template. Here is how I passed it to CDK before deploying the stack.

## What I changed in bootstrap

My stack only needed the queue and the table. The standard CDK bootstrap template also sets up resources for assets, including ECR. I put a template without ECR next to the wrapper script and called CDK from the wrapper like this:

```bash
npx cdk bootstrap \
  -c target=floci \
  --template "$SCRIPT_DIR/bootstrap-no-ecr.yaml"
```

The wrapper selected the Floci target and passed bootstrap-no-ecr.yaml with the --template flag.

## The order I used

From the project’s CDK directory, I started Floci, ran setup, bootstrapped, and then deployed:

```bash
bun run floci:up
bun run floci:setup
bun run floci:cdk:bootstrap
bun run floci:cdk:deploy
```

I checked the deployed table by creating, reading, updating, and deleting a to-do item. The to-do wrapper kept those commands pointed at the local endpoint.
