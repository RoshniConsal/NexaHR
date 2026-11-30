using Microsoft.Extensions.DependencyInjection;
using NexaHR.Application.Interfaces.Jira;

namespace NexaHR.Infrastructure.Services.Jira;

public static class JiraClientServiceCollectionExtensions
{
    public static IServiceCollection AddJiraReadOnlyClient(
        this IServiceCollection services)
    {
        services.AddSingleton<
            JiraClientConfigurationProvider>();

        services.AddSingleton<JiraIntegrationPermission>();
        services.AddScoped<JiraAuthorization>();
        services.AddScoped<IJiraConnectionService, JiraConnectionService>();
        services.AddScoped<IJiraAccountService, JiraAccountService>();
        services.AddScoped<IJiraMappingService, JiraMappingService>();

        services.AddScoped<IJiraSyncService, JiraSyncService>();
        services.AddScoped<IJiraSyncProcessor, JiraSyncProcessor>();
        services.AddHostedService<JiraSyncWorker>();
        services.AddSingleton<JiraEmployeeDisclosurePolicy>();
        services.AddScoped<IJiraTaskService, JiraTaskService>();

        services.AddHttpClient<
                IJiraClient,
                JiraRestClient>(client =>
            {
                // The transport applies a separate bounded
                // timeout to each request attempt.
                client.Timeout = Timeout.InfiniteTimeSpan;
            })
            .ConfigurePrimaryHttpMessageHandler(
                () => JiraHttpClientFactory.CreateHandler())
            .RemoveAllLoggers();

        return services;
    }
}
