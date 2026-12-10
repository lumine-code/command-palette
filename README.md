# command-palette

Find and run available commands with fuzzy search.

Fork of [pulsar-edit/pulsar](https://github.com/pulsar-edit/pulsar) (`packages/command-palette`).

The palette lists every command available for the focused element, so it always reflects the current context of the workspace.

Choosing a command closes the palette as soon as dispatch is accepted. Commands and recent-history writes finish independently, and execution or history errors appear as notifications. History records accepted invocations even when execution later fails. Keep-open mode retains the original target and lets you dispatch more commands while earlier ones are still running; each command owns its concurrency rules.

## Features

- **Fuzzy search**: filter commands by name and tags with fuzzy matching.
- **Availability**: commands remain searchable and appear grey when their current conditions prevent execution.
- **Recent commands**: recently used commands stay on top of the list while the query is empty and are remembered across windows, projects and restarts.
- **Keybinding hints**: each command shows its current keybindings for the focused element.
- **Local palettes**: each editor window has an independent palette that retains its original command target.
- **Repeated actions**: toggle keep-open mode from Actions or with F12 to run commands against the original target, with an accented frame or shadow marking the mode.
- **Hidden commands**: inspect commands excluded from the palette on demand.
- **Descriptions on demand**: the list opens on the names alone and explains them when asked.

![Search the editor command palette.](.github/demo.png)

![Run repeated commands while the accented palette stays open.](.github/demo-keep-open.png)

## Installation

To install `command-palette` search for it in the Install pane of the Lumine settings, or run the command `lumine --install lumine-code/command-palette`.

## Commands

Commands available in `lumine-workspace`:

- `command-palette:toggle`: open or close the command palette,
- `command-palette:show-hidden-commands`: open the palette listing only commands hidden from it,
- `command-palette:clear-recent`: forget the recently used commands.

Commands available in `.command-palette`:

- `command-palette:run-selected-command`: run the selected command on the element that opened the palette,
- `command-palette:copy-command-name`: copy the selected command's identifier, such as `core:close`, to the clipboard and close the palette,
- `command-palette:toggle-hidden-commands`: include the commands hidden from the palette by their packages,
- `command-palette:toggle-descriptions`: show each command's description, and match the query against it,
- `command-palette:remove-from-recent`: drop the selected command from the recent section, offered only while a recent one is selected.

## Customization

The palette is rendered inside a modal panel with the `command-palette` class. Adjust its appearance by adding CSS to your `styles.css`:

```css
.command-palette {
  font-size: 14px;
  .list-group {
    max-height: 20em;
  }
}
```

## Services

- [`command-palette.open`](docs/command-palette.open.md): provided to packages that open the palette in a specific editor window.
- `background-tips.provider`: provided to background-tips to teach command search.

## Contributing

Got ideas to make this package better, found a bug, or want to help add new features? Just drop your thoughts on GitHub. Any feedback is welcome!
