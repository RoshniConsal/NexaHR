# Hr360

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 22.3.0.

## Local development

Run the frontend and backend on the same host, either Windows or Ubuntu WSL.

From the repository root, start the API with its HTTP development profile:

```bash
dotnet run --project backend/src/NexaHR.Api --launch-profile http
```

SQL Server and local JWT configuration are separate prerequisites for the API. Keep local settings and secrets outside committed source. Once the API is running, open [the development OpenAPI document](http://localhost:5293/openapi/v1.json) to check that the API responds. This check does not establish database readiness.

From the `frontend` directory:

```bash
npm ci
npm start
```

Open [the frontend](http://localhost:4200). The API listens at `http://localhost:5293`, and the frontend development server forwards `/api/**` to `http://127.0.0.1:5293`. If sign-in reports that the service is temporarily unavailable, first check the direct OpenAPI URL and the proxy error in the frontend terminal.

### Override the development API target

Set `NEXAHR_API_PROXY_TARGET` before starting Angular. Use a bare HTTP(S) origin with an explicit port. HTTP is restricted to loopback. Change the target only to a backend you trust because the proxy forwards login credentials and authorization headers. Angular reads the setting at startup.

Bash, for an intentional HTTPS profile:

```bash
NEXAHR_API_PROXY_TARGET=https://localhost:7120 npm start
```

PowerShell, for the same HTTPS profile:

```powershell
$previous = $env:NEXAHR_API_PROXY_TARGET
$env:NEXAHR_API_PROXY_TARGET = 'https://localhost:7120'
try { npm start } finally { $env:NEXAHR_API_PROXY_TARGET = $previous }
```

The HTTPS profile also listens on HTTP, which can redirect away from the frontend origin. Set the proxy target directly to the HTTPS endpoint and ensure Node trusts its certificate and the certificate matches the hostname. For example, when needed, set `NODE_EXTRA_CA_CERTS` before starting Node to an approved PEM file containing the public development certificate or issuing CA. OS trust alone may not be reflected in Node's default CA store.

When Angular runs in WSL and the API runs on Windows, NAT and mirrored networking have different reachability. In NAT mode, a Windows loopback-only backend may be unreachable from WSL. Use a reachable, approved HTTPS endpoint with a matching certificate trusted by Node for a non-loopback target. The override selects the endpoint but does not establish connectivity.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
