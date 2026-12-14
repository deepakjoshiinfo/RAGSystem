using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Platform.Storage;
using System;
using System.Collections.Generic;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Threading.Tasks;

namespace RagCrossPlatformClient;

public partial class MainWindow : Window
{
    private readonly HttpClient _http = new() { Timeout = TimeSpan.FromMinutes(5) };

    public MainWindow()
    {
        InitializeComponent();
    }

    private async void UploadBtn_Click(object? sender, RoutedEventArgs e)
    {
        var files = await StorageProvider.OpenFilePickerAsync(new FilePickerOpenOptions
        {
            Title = "Select PDF, Excel, or Image",
            AllowMultiple = false,
            FileTypeFilter = new[]
            {
                new FilePickerFileType("Documents")
                {
                    Patterns = new[] { "*.pdf", "*.xlsx", "*.xls", "*.docx", "*.txt", "*.png", "*.jpg", "*.jpeg" }
                }
            }
        });

        if (files.Count == 0) return;
        var file = files[0];

        try
        {
            UploadBtn.IsEnabled = false;
            StatusText.Text = $"Uploading & indexing '{file.Name}'...";

            using var form = new MultipartFormDataContent();
            await using var fileStream = await file.OpenReadAsync();
            var streamContent = new StreamContent(fileStream);
            streamContent.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
            form.Add(streamContent, "file", file.Name);

            using var request = new HttpRequestMessage(HttpMethod.Post, $"{ServerUrlBox.Text?.TrimEnd('/')}/api/documents/upload");
            request.Headers.Add("X-Tenant-Id", TenantIdBox.Text?.Trim());
            request.Content = form;

            var response = await _http.SendAsync(request);
            response.EnsureSuccessStatusCode();

            StatusText.Text = $"Indexed '{file.Name}' for tenant [{TenantIdBox.Text}].";
            ChatHistoryBox.Text += $"[System] Uploaded: {file.Name}\n\n";
        }
        catch (Exception ex)
        {
            StatusText.Text = $"Upload failed: {ex.Message}";
        }
        finally
        {
            UploadBtn.IsEnabled = true;
        }
    }

    private async void AskBtn_Click(object? sender, RoutedEventArgs e) => await SendQuestionAsync();

    private async void QuestionBox_KeyDown(object? sender, KeyEventArgs e)
    {
        if (e.Key == Key.Enter) await SendQuestionAsync();
    }

    private async Task SendQuestionAsync()
    {
        var question = QuestionBox.Text?.Trim();
        if (string.IsNullOrEmpty(question)) return;

        QuestionBox.Clear();
        AskBtn.IsEnabled = false;
        StatusText.Text = "Searching documents and generating answer...";
        ChatHistoryBox.Text += $"You: {question}\n";

        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, $"{ServerUrlBox.Text?.TrimEnd('/')}/api/chat/ask");
            request.Headers.Add("X-Tenant-Id", TenantIdBox.Text?.Trim());
            request.Content = JsonContent.Create(new { Question = question });

            var response = await _http.SendAsync(request);
            response.EnsureSuccessStatusCode();

            var result = await response.Content.ReadFromJsonAsync<AskResponse>();
            var sourcesText = (result?.Sources != null && result.Sources.Count > 0)
                ? $"\nSources: {string.Join(", ", result.Sources)}"
                : "";

            ChatHistoryBox.Text += $"AI: {result?.Answer}{sourcesText}\n\n----------------------------------------\n\n";
            StatusText.Text = "Ready.";
        }
        catch (Exception ex)
        {
            StatusText.Text = "Query failed.";
            ChatHistoryBox.Text += $"[Error]: {ex.Message}\n\n";
        }
        finally
        {
            AskBtn.IsEnabled = true;
        }
    }

    private record AskResponse(string Answer, List<string> Sources);
}