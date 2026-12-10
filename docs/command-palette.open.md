# command-palette.open

Opens the command palette in the editor window containing the supplied element.

|             |                                         |
| ----------- | --------------------------------------- |
| Version     | `1.0.0`                                 |
| Provided by | `provideCommandPaletteOpen()`           |
| Consumed by | Packages that open the command palette. |
| Owner       | `command-palette`                       |

## Registration

```json
{
  "consumedServices": {
    "command-palette.open": {
      "versions": { "^1.0.0": "consumeCommandPaletteOpen" }
    }
  }
}
```

## Contract

| Member         | Description                                                  |
| -------------- | ------------------------------------------------------------ |
| `open(origin)` | Accepts a connected `Element` and returns a `Promise<void>`. |

## Minimal example

```js
const { Disposable } = require("lumine");

module.exports = {
  consumeCommandPaletteOpen(service) {
    this.commandPalette = service;
    return new Disposable(() => {
      if (this.commandPalette === service) this.commandPalette = null;
    });
  },

  showCommands(event) {
    return this.commandPalette?.open(event.currentTarget);
  },
};
```

## Behavior

The origin determines the window. The palette uses the element focused in that window when it opens as the target for command availability and execution. If the document body has focus, it uses the window's workspace element. Dismissing the palette restores focus through the window's modal host. A request while the palette is already visible keeps the original command target and shows the ordinary command list.

The promise resolves after the list is ready. A detached origin or an origin outside a live editor window leaves the workspace unchanged.

## Teardown

Return a `Disposable` that releases the service reference when its provider withdraws. A request through a retired service completes without opening a palette.

## Versioning

The provider declares `1.0.0`. Consumers declare `^1.0.0`.
