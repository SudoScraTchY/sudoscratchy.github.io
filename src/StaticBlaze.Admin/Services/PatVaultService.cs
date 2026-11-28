using Microsoft.JSInterop;

namespace StaticBlaze.Admin.Services;

/// <summary>
/// Thin wrapper over the WebCrypto vault in wwwroot/js/patVault.js.
/// AES-GCM-256 + PBKDF2-SHA256 (310k iterations); ciphertext in localStorage,
/// the derived key lives only in the JS module's memory and dies with the page.
/// </summary>
public sealed class PatVaultService(IJSRuntime js)
{
    private IJSObjectReference? _module;

    private async Task<IJSObjectReference> ModuleAsync()
    {
        try
        {
            _module ??= await js.InvokeAsync<IJSObjectReference>("import", "./js/patVault.js");
            return _module;
        }
        catch (JSException ex)
        {
            throw new InvalidOperationException("Failed to load PAT vault JS module.", ex);
        }
    }

    public async Task<bool> HasVaultAsync()
    {
        var m = await ModuleAsync();
        try { return await m.InvokeAsync<bool>("hasVault"); }
        catch (JSException) { return false; }
    }

    public async Task CreateVaultAsync(string passphrase, string token)
    {
        var m = await ModuleAsync();
        try { await m.InvokeVoidAsync("createVault", passphrase, token); }
        catch (JSException ex) { throw new InvalidOperationException("Failed to create PAT vault.", ex); }
    }

    /// <summary>Returns the PAT, or throws on wrong passphrase / corrupt vault.</summary>
    public async Task<string> UnlockAsync(string passphrase)
    {
        var m = await ModuleAsync();
        try { return await m.InvokeAsync<string>("unlock", passphrase); }
        catch (JSException ex) { throw new InvalidOperationException("Failed to unlock PAT vault.", ex); }
    }

    public async Task LockAsync()
    {
        var m = await ModuleAsync();
        try { await m.InvokeVoidAsync("lock"); }
        catch (JSException) { }
    }

    public async Task DestroyVaultAsync()
    {
        var m = await ModuleAsync();
        try { await m.InvokeVoidAsync("destroyVault"); }
        catch (JSException) { }
    }
}
