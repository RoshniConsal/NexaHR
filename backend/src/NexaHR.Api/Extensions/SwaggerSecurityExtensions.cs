using Microsoft.AspNetCore.Authorization;
using Microsoft.OpenApi;

namespace NexaHR.Api.Extensions;

public static class SwaggerSecurityExtensions
{
    public static IServiceCollection AddNexaHRSwaggerSecurity(
        this IServiceCollection services)
    {
        services.AddOpenApi(options =>
        {
            options.AddDocumentTransformer(
                (document, context, cancellationToken) =>
                {
                    document.Components ??= new OpenApiComponents();

                    document.Components.SecuritySchemes ??=
                        new Dictionary<string, IOpenApiSecurityScheme>();

                    document.Components.SecuritySchemes["Bearer"] =
                        new OpenApiSecurityScheme
                        {
                            Type = SecuritySchemeType.Http,
                            Scheme = "bearer",
                            BearerFormat = "JWT",
                            Description =
                                "Paste the access token only, without Bearer."
                        };

                    document.Security ??= [];
                    document.Security.Add(
                        new OpenApiSecurityRequirement
                        {
                            [new OpenApiSecuritySchemeReference(
                                "Bearer", document)] = []
                        });

                    return Task.CompletedTask;
                });

            options.AddOperationTransformer(
                (operation, context, cancellationToken) =>
                {
                    var metadata =
                        context.Description.ActionDescriptor.EndpointMetadata;

                    var anonymous =
                        metadata.OfType<IAllowAnonymous>().Any();

                    var requiresAuthorization =
                        metadata.OfType<IAuthorizeData>().Any();

                    if (anonymous || !requiresAuthorization)
                    {
                        operation.Security = [];
                    }

                    return Task.CompletedTask;
                });
        });

        return services;
    }
}
