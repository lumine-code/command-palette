describe("command-palette", () => {
  const primary = process.platform === "darwin" ? "cmd" : "ctrl";
  let workspaceElement, mainModule, palette, commandDisposables;

  beforeEach(async () => {
    workspaceElement = lumine.views.getView(lumine.workspace);
    jasmine.attachToDOM(workspaceElement);
    commandDisposables = [];
    commandDisposables.push(
      lumine.commands.add("lumine-workspace", "command-palette-spec:noop", {
        // The nonsense word is what makes a description-only query provable:
        // nothing else in the registry can match it.
        description: "A command with a description mentioning zzyzx.",
        didDispatch() {},
      }),
      lumine.commands.add("lumine-workspace", "command-palette-spec:hidden", {
        didDispatch() {},
        hiddenInCommandPalette: true,
      }),
    );
    // The package defers activation until one of its commands is dispatched,
    // so trigger it with the side-effect-free clear-recent command.
    const activation = lumine.packages.activatePackage("command-palette");
    const clearRecent = lumine.commands.dispatch(workspaceElement, "command-palette:clear-recent");
    const pack = await activation;
    await clearRecent;
    mainModule = pack.mainModule;
    palette = mainModule.list;
  });

  afterEach(async () => {
    await lumine.packages.deactivatePackage("command-palette");
    for (const disposable of commandDisposables) disposable.dispose();
  });

  async function openPalette(command = "command-palette:toggle") {
    await lumine.commands.dispatch(workspaceElement, command);
    await lumine.views.getNextUpdatePromise();
    return palette.selectList;
  }

  function listedCommandNames() {
    const items = palette.selectList.getElement().querySelectorAll("li[data-event-name]");
    return Array.from(items, (li) => li.dataset.eventName);
  }

  function getActionsElement() {
    return workspaceElement.querySelector(".select-list-actions lumine-input-dialog");
  }

  describe("command-palette:toggle", () => {
    it("shows the palette with the commands available for the focused element", async () => {
      const selectList = await openPalette();
      expect(palette.selectListHost.isVisible()).toBe(true);

      const names = listedCommandNames();
      expect(names.length).toBeGreaterThan(0);

      const visibleCommands = lumine.commands
        .findCommands({ target: palette.activeElement })
        .filter((command) => !command.hiddenInCommandPalette);
      // Every available command is in the list; the view renders them in
      // 99-row batches behind the library's Show more row.
      expect(selectList.getItems().length).toBe(visibleCommands.length);
      expect(
        selectList.getItems().some((command) => command.name === "command-palette-spec:noop"),
      ).toBe(true);
      expect(names.length).toBe(Math.min(visibleCommands.length, 99));
      if (visibleCommands.length > 99) {
        expect(selectList.getElement().querySelector(".show-more-item")).not.toBeNull();
      }
    });

    it("evaluates only the selected catalogue in one registry batch per load", () => {
      const visible = jasmine.createSpy("visible availability").and.returnValue(true);
      const hidden = jasmine.createSpy("hidden availability").and.returnValue(false);
      const checked = jasmine.createSpy("hidden choice").and.returnValue("mixed");
      const name = "command-palette-spec:scoped";
      commandDisposables.push(
        lumine.commands.add(workspaceElement, {
          "command-palette-spec:visible": { isAvailable: visible, didDispatch() {} },
          [name]: { hiddenInCommandPalette: true, isAvailable: hidden, checked, didDispatch() {} },
        }),
      );
      const batch = spyOn(lumine.commands, "getCommandPresentations").and.callThrough();
      spyOn(lumine.commands, "findCommands").and.throwError("used the unbatched command lookup");
      spyOn(lumine.commands, "getCommandPresentation").and.throwError(
        "used the single-command presentation lookup",
      );
      palette.activeElement = workspaceElement;

      expect(palette.loadCommands().some((command) => command.name === name)).toBe(false);
      expect(batch).toHaveBeenCalledTimes(1);
      expect(visible).toHaveBeenCalledTimes(1);
      expect(hidden).not.toHaveBeenCalled();
      expect(checked).not.toHaveBeenCalled();

      palette.showHiddenCommands = true;
      const item = palette.loadCommands().find((command) => command.name === name);
      expect(item).toEqual(jasmine.objectContaining({ enabled: false, checked: "mixed" }));
      expect(batch).toHaveBeenCalledTimes(2);
      expect(visible).toHaveBeenCalledTimes(1);
      expect(hidden).toHaveBeenCalledTimes(1);
      expect(hidden.calls.first().args[0].target).toBe(workspaceElement);
      expect(checked).toHaveBeenCalledTimes(1);
    });

    it("hides the palette when it is already visible", async () => {
      await openPalette();
      expect(palette.selectListHost.isVisible()).toBe(true);
      await lumine.commands.dispatch(workspaceElement, "command-palette:toggle");
      expect(palette.selectListHost.isVisible()).toBe(false);
    });

    it("shows the keybindings bound to the listed commands", async () => {
      await openPalette();
      const toggleItem = palette.selectList
        .getElement()
        .querySelector("li[data-event-name='command-palette:toggle']");
      expect(toggleItem).not.toBeNull();
      const binding = lumine.keymaps
        .findKeyBindings({ target: workspaceElement })
        .find((keyBinding) => keyBinding.command === "command-palette:toggle");
      if (binding) {
        expect(toggleItem.querySelector("kbd.key-binding")).not.toBeNull();
      }
    });

    it("shows F11 only for its editor override while leaving the workspace command runnable", async () => {
      const fullscreenCommand = "command-palette-spec:fullscreen";
      const expandCommand = "command-palette-spec:expand";
      const runFullscreen = jasmine.createSpy("runFullscreen");
      commandDisposables.push(
        lumine.commands.add("lumine-workspace", fullscreenCommand, (event) =>
          runFullscreen(event.target),
        ),
        lumine.commands.add("lumine-text-editor:not([mini])", expandCommand, () => {}),
        lumine.keymaps.add("command-palette-spec-default", {
          "lumine-workspace": { f11: fullscreenCommand },
        }),
      );
      const override = lumine.keymaps.add("command-palette-spec-override", {
        "lumine-text-editor:not([mini])": { f11: expandCommand },
      });
      commandDisposables.push(override);

      const editor = await lumine.workspace.open();
      editor.element.focus();
      const focusedElement = document.activeElement;
      expect(editor.element.contains(focusedElement)).toBe(true);
      const selectList = await openPalette();
      await selectList.setQuery("command palette spec");

      expect(palette.activeElement).toBe(focusedElement);
      expect(selectList.getQueryEditor().element.contains(document.activeElement)).toBe(true);
      const fullscreen = selectList.getItems().find((item) => item.name === fullscreenCommand);
      const expand = selectList.getItems().find((item) => item.name === expandCommand);
      expect(fullscreen.enabled).toBe(true);
      expect(fullscreen.keystrokes).toEqual([]);
      expect(expand.keystrokes).toEqual(["f11"]);
      const shortcutLabels = (command) =>
        Array.from(
          selectList
            .getElement()
            .querySelectorAll(`li[data-event-name='${command}'] kbd.key-binding`),
          (kbd) => kbd.textContent,
        );
      expect(shortcutLabels(fullscreenCommand)).toEqual([]);
      expect(shortcutLabels(expandCommand)).toEqual(["F11"]);

      await selectList.selectItemById(fullscreenCommand);
      await selectList.confirmSelection();
      expect(runFullscreen).toHaveBeenCalledOnceWith(focusedElement);
      expect(palette.selectListHost.isVisible()).toBe(false);

      override.dispose();
      editor.element.focus();
      await openPalette();
      await selectList.setQuery("command palette spec");
      expect(shortcutLabels(fullscreenCommand)).toEqual(["F11"]);
      expect(shortcutLabels(expandCommand)).toEqual([]);
    });

    it("opens on the command names alone, descriptions withheld", async () => {
      await openPalette();
      const item = palette.selectList
        .getElement()
        .querySelector("li[data-event-name='command-palette-spec:noop']");

      expect(palette.showDescriptions).toBe(false);
      expect(item.querySelector(".secondary-line")).toBeNull();
    });
  });

  describe("command-palette:show-hidden-commands", () => {
    it("lists only the commands hidden from the palette", async () => {
      await openPalette("command-palette:show-hidden-commands");
      const names = listedCommandNames();
      expect(names).toContain("command-palette-spec:hidden");
      expect(names).not.toContain("command-palette-spec:noop");
    });

    it("recomputes the list when toggling between hidden and visible commands", async () => {
      await openPalette();
      expect(listedCommandNames()).toContain("command-palette-spec:noop");
      palette.hide();

      await openPalette("command-palette:show-hidden-commands");
      expect(listedCommandNames()).toContain("command-palette-spec:hidden");
      palette.hide();

      await openPalette();
      const names = listedCommandNames();
      expect(names).toContain("command-palette-spec:noop");
      expect(names).not.toContain("command-palette-spec:hidden");
    });
  });

  describe("live command updates", () => {
    it("keeps the latest catalogue when a command is registered during the opening load", async () => {
      const loadCommands = palette.loadCommands.bind(palette);
      let firstLoad = true;
      spyOn(palette, "loadCommands").and.callFake(() => {
        const commands = loadCommands();
        if (firstLoad) {
          firstLoad = false;
          queueMicrotask(() => {
            commandDisposables.push(
              lumine.commands.add("lumine-workspace", "command-palette-spec:during-open", () => {}),
            );
          });
        }
        return commands;
      });

      await openPalette();
      await flushMicrotasks();
      await lumine.views.getNextUpdatePromise();

      expect(listedCommandNames()).toContain("command-palette-spec:during-open");
      expect(palette.selectList.isLoading()).toBe(false);
    });

    it("leaves unchanged presentations and expanded pages intact after availability invalidation", async () => {
      const commands = Object.fromEntries(
        Array.from({ length: 120 }, (_, index) => [`pagination-spec:command-${index}`, () => {}]),
      );
      commandDisposables.push(lumine.commands.add("lumine-workspace", commands));
      const selectList = await openPalette();
      await selectList.setQuery("pagination-spec");
      await selectList.showMore();
      await selectList.selectItemById("pagination-spec:command-119");
      const names = listedCommandNames();
      const firstRow = selectList.getElement().querySelector("li[data-event-name]");
      const setItems = spyOn(selectList, "setItems").and.callThrough();
      const setLoading = spyOn(selectList, "setLoadingState").and.callThrough();
      expect(names.length).toBe(120);

      for (let index = 0; index < 3; index++) {
        lumine.commands.invalidateAvailability();
        await flushMicrotasks();
      }

      expect(listedCommandNames()).toEqual(names);
      expect(selectList.getElement().querySelector("li[data-event-name]")).toBe(firstRow);
      expect(selectList.getSelectedItem().name).toBe("pagination-spec:command-119");
      expect(setItems).not.toHaveBeenCalled();
      expect(setLoading).not.toHaveBeenCalled();
    });

    it("refreshes repeated availability changes without loading or losing the current query and selection", async () => {
      let available = true;
      commandDisposables.push(
        lumine.commands.add("lumine-workspace", "command-palette-spec:conditional", {
          isAvailable: () => available,
          didDispatch() {},
        }),
      );
      const selectList = await openPalette();
      await selectList.setQuery("palette-spec");
      await selectList.selectItemById("command-palette-spec:conditional");
      const setLoading = spyOn(selectList, "setLoadingState").and.callThrough();
      const target = palette.activeElement;

      for (const value of [false, true, false, true]) {
        available = value;
        lumine.commands.invalidateAvailability();
        // Matching settles before the final list render. Observe the row that
        // changed instead of accepting the earlier non-filtering state.
        await waitForFrames(
          () =>
            !selectList.isFiltering() &&
            selectList
              .getElement()
              .querySelector("li[data-event-name='command-palette-spec:conditional']")
              ?.classList.contains("disabled") === !value,
          { description: "the command's updated availability to be rendered" },
        );

        const row = selectList
          .getElement()
          .querySelector("li[data-event-name='command-palette-spec:conditional']");
        expect(row.classList.contains("disabled")).toBe(!value);
        expect(selectList.getQuery()).toBe("palette-spec");
        expect(selectList.getSelectedItem().name).toBe("command-palette-spec:conditional");
        expect(palette.activeElement).toBe(target);
        expect(selectList.isLoading()).toBe(false);
        expect(selectList.getElement().querySelector(".loading-message")).toBeNull();
      }

      expect(setLoading).not.toHaveBeenCalled();
    });

    it("adds and removes commands in the visible catalogue without showing loading", async () => {
      const selectList = await openPalette();
      await selectList.setQuery("palette-spec");
      await selectList.selectItemById("command-palette-spec:noop");
      const setLoading = spyOn(selectList, "setLoadingState").and.callThrough();
      const registration = lumine.commands.add(
        "lumine-workspace",
        "command-palette-spec:late-command",
        () => {},
      );
      commandDisposables.push(registration);
      await waitForFrames(
        () =>
          !selectList.isFiltering() &&
          listedCommandNames().includes("command-palette-spec:late-command"),
        { description: "the registered command to be rendered in the palette" },
      );

      expect(listedCommandNames()).toContain("command-palette-spec:late-command");
      expect(selectList.getSelectedItem().name).toBe("command-palette-spec:noop");
      registration.dispose();
      await waitForFrames(
        () =>
          !selectList.isFiltering() &&
          !listedCommandNames().includes("command-palette-spec:late-command"),
        { description: "the disposed command to leave the rendered palette" },
      );

      expect(listedCommandNames()).not.toContain("command-palette-spec:late-command");
      expect(selectList.getQuery()).toBe("palette-spec");
      expect(selectList.getSelectedItem().name).toBe("command-palette-spec:noop");
      expect(setLoading).not.toHaveBeenCalled();
    });

    it("ignores availability changes belonging to another command subtree", async () => {
      await openPalette();
      const presentations = spyOn(lumine.commands, "getCommandPresentations").and.callThrough();

      lumine.commands.invalidateAvailability({ target: palette.selectList.getElement() });
      await flushMicrotasks();

      expect(presentations).not.toHaveBeenCalled();
    });
  });

  describe("command-palette:toggle-descriptions", () => {
    const NOOP_SECONDARY = "li[data-event-name='command-palette-spec:noop'] .secondary-line";

    function secondaryLine() {
      return palette.selectList.getElement().querySelector(NOOP_SECONDARY);
    }

    async function dispatchToggle() {
      await lumine.commands.dispatch(
        palette.selectList.getQueryEditor().element,
        "command-palette:toggle-descriptions",
      );
      await lumine.views.getNextUpdatePromise();
    }

    it("adds the secondary line and takes it away again on a second dispatch", async () => {
      await openPalette();
      expect(secondaryLine()).toBeNull();

      await dispatchToggle();
      expect(palette.showDescriptions).toBe(true);
      expect(secondaryLine().textContent).toBe("A command with a description mentioning zzyzx.");

      await dispatchToggle();
      expect(palette.showDescriptions).toBe(false);
      expect(secondaryLine()).toBeNull();
    });

    it("only matches a description once it is on screen", async () => {
      const selectList = await openPalette();
      await selectList.setQuery("zzyzx");
      expect(listedCommandNames()).not.toContain("command-palette-spec:noop");

      await dispatchToggle();
      expect(listedCommandNames()).toContain("command-palette-spec:noop");
    });

    it("goes back to the names alone on the next open, filter included", async () => {
      const selectList = await openPalette();
      await dispatchToggle();
      expect(palette.showDescriptions).toBe(true);
      palette.hide();

      await openPalette();
      expect(palette.showDescriptions).toBe(false);
      // The candidates dropped the descriptions again, not just the rows: the
      // reset marks the list stale, so reopening rebuilds it.
      await selectList.setQuery("zzyzx");
      expect(listedCommandNames()).not.toContain("command-palette-spec:noop");
    });

    it("keeps its description chord inside the palette", async () => {
      const selectList = await openPalette();
      const bindings = lumine.keymaps.findKeyBindings({
        target: selectList.getQueryEditor().element,
        command: "command-palette:toggle-descriptions",
      });

      expect(bindings.map((binding) => binding.keystrokes)).toContain(`${primary}-k d`);
    });
  });

  describe("recently used commands", () => {
    it("persists confirmed commands in global storage", async () => {
      const selectList = await openPalette();
      const item = palette.commands.find((command) => command.name === "command-palette-spec:noop");
      expect(item).toBeDefined();
      await selectList.selectItem(item);
      await selectList.confirmSelection();

      expect(selectList.getRecentItemIds()[0]).toBe("command-palette-spec:noop");
      await conditionPromise(
        () => mainModule.globalState.get("recentCommands", [])[0] === "command-palette-spec:noop",
      );
      expect(mainModule.globalState.get("recentCommands")).toEqual(["command-palette-spec:noop"]);
    });

    it("dispatches the confirmed command on the previously focused element", async () => {
      let dispatched = false;
      commandDisposables.push(
        lumine.commands.add("lumine-workspace", "command-palette-spec:confirm-me", {
          didDispatch() {
            dispatched = true;
          },
        }),
      );
      const selectList = await openPalette();
      const item = palette.commands.find(
        (command) => command.name === "command-palette-spec:confirm-me",
      );
      expect(item).toBeDefined();
      await selectList.selectItem(item);
      await selectList.confirmSelection();
      expect(dispatched).toBe(true);
    });

    it("repeats commands against the captured editor after another document becomes active", async () => {
      const target = await lumine.workspace.open();
      const other = await lumine.workspace.open();
      const events = [];
      commandDisposables.push(
        lumine.commands.add(target.element, "command-palette-spec:repeat", {
          didDispatch: async (event) => {
            events.push(event.target);
            await lumine.workspace.open(other);
          },
        }),
      );
      await lumine.workspace.open(target);
      target.element.focus();
      await palette.show();
      const capturedTarget = palette.activeElement;
      expect(target.element.contains(capturedTarget)).toBe(true);
      const selectList = palette.selectList;
      await selectList.setQuery("command palette spec repeat");
      await selectList.runAction("select-list:toggle-keep-open");

      await selectList.confirmSelection();
      await selectList.confirmSelection();

      expect(events).toEqual([capturedTarget, capturedTarget]);
      expect(palette.activeElement).toBe(capturedTarget);
      expect(palette.selectListHost.isVisible()).toBe(true);
      expect(selectList.getQuery()).toBe("command palette spec repeat");
      expect(lumine.workspace.getActivePaneItem()).toBe(other);
    });

    it("runs the selected command through its semantic action exactly once", async () => {
      let dispatchCount = 0;
      commandDisposables.push(
        lumine.commands.add("lumine-workspace", "command-palette-spec:run-once", {
          didDispatch() {
            dispatchCount++;
          },
        }),
      );
      const selectList = await openPalette();
      const item = palette.commands.find(
        (command) => command.name === "command-palette-spec:run-once",
      );
      await selectList.selectItem(item);

      await palette.selectListHost.showActions();
      const actionsList = getActionsElement();
      await lumine.commands.dispatch(actionsList, "command-palette:run-selected-command");

      expect(dispatchCount).toBe(1);
      expect(selectList.getRecentItemIds()[0]).toBe("command-palette-spec:run-once");
      expect(palette.selectListHost.isVisible()).toBe(false);
    });

    it("drops one command from the section without closing the palette", async () => {
      const selectList = await openPalette();
      const item = palette.commands.find((command) => command.name === "command-palette-spec:noop");
      await selectList.recordRecentItem(item);
      await selectList.selectItem(item);

      await selectList.runAction("select-list:remove-recent");

      expect(selectList.getRecentItemIds()).toEqual([]);
      expect(palette.selectListHost.isVisible()).toBe(true);
      expect(selectList.getSelectedItem().name).toBe("command-palette-spec:noop");
    });

    it("offers the action only while a recent command is selected", async () => {
      const selectList = await openPalette();
      const item = palette.commands.find((command) => command.name === "command-palette-spec:noop");
      const other = palette.commands.find((command) => command.name !== item.name);
      await selectList.recordRecentItem(item);

      await selectList.selectItem(item);
      let actions = selectList.getAvailableActions().map((action) => action.command);
      expect(actions).toContain("select-list:remove-recent");

      await selectList.selectItem(other);
      actions = selectList.getAvailableActions().map((action) => action.command);
      expect(actions).not.toContain("select-list:remove-recent");
      expect(actions).toContain("command-palette:toggle-descriptions");
    });

    it("caps the list at the configured recent count", async () => {
      lumine.config.set("command-palette.recentCount", 2);
      const selectList = await openPalette();
      const items = selectList.getItems().slice(0, 3);
      for (const item of items) await selectList.recordRecentItem(item);
      expect(selectList.getRecentItemIds()).toEqual([items[2].name, items[1].name]);
    });

    it("separates recent commands from the rest of the rendered list", async () => {
      const selectList = await openPalette();
      const item = palette.commands.find((command) => command.name === "command-palette-spec:noop");
      await selectList.recordRecentItem(item);

      await openPalette();
      const separator = selectList.getElement().querySelector(".select-list-separator");
      expect(separator.previousElementSibling.dataset.eventName).toBe("command-palette-spec:noop");
      expect(separator.nextElementSibling.dataset.eventName).toBeTruthy();
      expect(listedCommandNames()[0]).toBe("command-palette-spec:noop");

      await selectList.setQuery("noop");
      expect(selectList.getElement().querySelector(".select-list-separator")).toBeNull();
    });

    it("clears the list with command-palette:clear-recent", async () => {
      const selectList = await openPalette();
      const item = palette.commands.find((command) => command.name === "command-palette-spec:noop");
      await selectList.recordRecentItem(item);
      expect(selectList.getRecentItemIds().length).toBe(1);

      await lumine.commands.dispatch(workspaceElement, "command-palette:clear-recent");
      expect(selectList.getRecentItemIds()).toEqual([]);
    });

    it("reads global history before constructing the palette", async () => {
      await lumine.packages.deactivatePackage("command-palette");
      mainModule = (await lumine.packages.activatePackage("command-palette")).mainModule;
      expect(mainModule.list).toBeNull();

      const recentlyUsed = ["command-palette-spec:noop", "command-palette:toggle"];
      await mainModule.globalState.update("recentCommands", recentlyUsed);

      expect(mainModule.list).toBeNull();
      expect(mainModule.globalState.get("recentCommands")).toEqual(recentlyUsed);
      palette = mainModule.ensureList();
      const selectList = await openPalette();
      expect(selectList.getRecentItemIds()).toEqual(recentlyUsed);
      expect(listedCommandNames().slice(0, 2)).toEqual(recentlyUsed);
    });

    it("updates an existing palette when global history changes and retains it on use", async () => {
      const selectList = await openPalette();
      const item = selectList
        .getItems()
        .find((command) => command.name === "command-palette-spec:noop");
      await selectList.recordRecentItem(item);
      const recentlyUsed = ["command-palette:toggle"];
      await mainModule.globalState.update("recentCommands", recentlyUsed);
      await lumine.views.getNextUpdatePromise();

      expect(lumine.packages.getActivePackage("command-palette").mainModule).toBe(mainModule);
      expect(mainModule.list).toBe(palette);
      expect(selectList.getRecentItemIds()).toEqual(recentlyUsed);
      expect(listedCommandNames()[0]).toBe("command-palette:toggle");
      await selectList.selectItemById("command-palette-spec:noop");
      await selectList.confirmSelection();
      await conditionPromise(
        () => mainModule.globalState.get("recentCommands", [])[0] === "command-palette-spec:noop",
      );
      expect(mainModule.globalState.get("recentCommands")).toEqual([
        "command-palette-spec:noop",
        "command-palette:toggle",
      ]);
    });

    it("clears the existing palette when global history is removed", async () => {
      const selectList = await openPalette();
      await selectList.recordRecentItem(
        selectList.getItems().find((command) => command.name === "command-palette-spec:noop"),
      );

      await mainModule.globalState.update("recentCommands", undefined);

      expect(selectList.getRecentItemIds()).toEqual([]);
      expect(mainModule.globalState.get("recentCommands", [])).toEqual([]);
    });

    it("retains global history across package reactivation without mutating previous reads", async () => {
      const selectList = await openPalette();
      await selectList.recordRecentItem(
        selectList.getItems().find((command) => command.name === "command-palette-spec:noop"),
      );
      const snapshot = mainModule.globalState.get("recentCommands");

      await selectList.clearRecentItems();
      await selectList.recordRecentItem(
        selectList.getItems().find((command) => command.name === "command-palette:toggle"),
      );
      expect(snapshot).toEqual(["command-palette-spec:noop"]);

      await lumine.packages.deactivatePackage("command-palette");
      mainModule = (await lumine.packages.activatePackage("command-palette")).mainModule;
      expect(mainModule.globalState.get("recentCommands")).toEqual(["command-palette:toggle"]);
      palette = mainModule.ensureList();
      expect(palette.selectList.getRecentItemIds()).toEqual(["command-palette:toggle"]);
      expect(snapshot).toEqual(["command-palette-spec:noop"]);
    });
  });

  describe("query handling", () => {
    it("resets the query on reopen, and restores it on request", async () => {
      const selectList = await openPalette();
      selectList.getQueryEditor().setText("noop");
      palette.hide();

      palette.show();
      expect(selectList.getQuery()).toBe("");

      palette.selectListHost.restoreQuery();
      expect(selectList.getQuery()).toBe("noop");
    });

    it("matches spaced display names when the query uses hyphens", async () => {
      const selectList = await openPalette();
      await selectList.setQuery("palette-spec-noop");
      expect(listedCommandNames()).toEqual(["command-palette-spec:noop"]);
    });
  });

  describe("item actions", () => {
    it("derives its actions from the command registration", async () => {
      const selectList = await openPalette();
      const item = palette.commands.find((command) => command.name === "command-palette-spec:noop");
      await selectList.selectItem(item);
      const actions = selectList.getAvailableActions();
      const byCommand = new Map(actions.map((action) => [action.command, action]));

      const runSelected = byCommand.get("command-palette:run-selected-command");
      expect(runSelected.name).toBe("Run Selected Command");
      expect(runSelected.description).toBe(
        "Run the selected command on the element that opened the palette.",
      );
      expect(runSelected.keystrokes).toEqual(["enter"]);

      const toggleHidden = byCommand.get("command-palette:toggle-hidden-commands");
      expect(toggleHidden.name).toBe("Toggle Hidden Commands");
      expect(toggleHidden.description).toBe(
        "Include the commands hidden from the palette by their packages.",
      );
      expect(toggleHidden.keystrokes).toEqual([`${primary}-k shift-d`]);
      // It changes what the list shows rather than acting on the selected row.
      expect(toggleHidden.context).toBe("dialog");

      const toggleDescriptions = byCommand.get("command-palette:toggle-descriptions");
      expect(toggleDescriptions.name).toBe("Toggle Descriptions");
      expect(toggleDescriptions.description).toBe(
        "Show each command's description, and match the query against it.",
      );
      expect(toggleDescriptions.keystrokes).toEqual([`${primary}-k d`]);
      expect(toggleDescriptions.context).toBe("dialog");

      // Every action explains itself with more than a restated title.
      for (const action of actions) {
        expect(action.description).toBeTruthy();
      }

      // Chrome and workspace-scope commands stay out: the actions list shows
      // only what the dialog contributes itself.
      expect(byCommand.has("core:confirm")).toBe(false);
      expect(byCommand.has("select-list:actions")).toBe(false);
      expect(byCommand.has("command-palette:toggle")).toBe(false);
      expect(byCommand.has("command-palette:show-hidden-commands")).toBe(false);
      expect(byCommand.has("command-palette:clear-recent")).toBe(false);
    });

    it("keeps clear recent available without a match while history exists", async () => {
      const selectList = await openPalette();
      await selectList.setRecentItemIds(["command-palette-spec:noop"]);
      await selectList.setQuery("no-command-can-match-this-query-zzyzx");

      const actions = selectList.getAvailableActions();
      const byCommand = new Map(actions.map((action) => [action.command, action]));
      expect(selectList.getSelectedItem()).toBeNull();
      expect(byCommand.has("command-palette:run-selected-command")).toBe(false);
      expect(byCommand.get("select-list:clear-recents").context).toBe("dialog");
      expect(byCommand.has("command-palette:toggle-hidden-commands")).toBe(true);
      expect(byCommand.has("command-palette:toggle-descriptions")).toBe(true);
    });

    it("shows the actions as a flow step and toggles the hidden commands", async () => {
      await openPalette();
      expect(listedCommandNames()).toContain("command-palette-spec:noop");

      await palette.selectListHost.showActions();

      const actionsList = getActionsElement();
      expect(actionsList).not.toBeNull();
      expect(lumine.workspace.getModalTrail()).toEqual(["Commands", "Actions"]);
      expect(actionsList.classList.contains("command-palette")).toBe(false);

      await lumine.commands.dispatch(actionsList, "command-palette:toggle-hidden-commands");

      expect(palette.selectListHost.isVisible()).toBe(true);
      expect(palette.showHiddenCommands).toBe(true);
      await lumine.views.getNextUpdatePromise();
      const names = listedCommandNames();
      expect(names).toContain("command-palette-spec:hidden");
      expect(names).not.toContain("command-palette-spec:noop");
    });

    // Returning from the shared action picker resumes the palette instead of
    // opening it afresh, so display state must survive that round trip.
    it("shows the descriptions when run from the actions list", async () => {
      await openPalette();
      await palette.selectListHost.showActions();

      const actionsList = getActionsElement();
      await lumine.commands.dispatch(actionsList, "command-palette:toggle-descriptions");

      expect(palette.showDescriptions).toBe(true);
      await lumine.views.getNextUpdatePromise();
      expect(
        palette.selectList
          .getElement()
          .querySelector("li[data-event-name='command-palette-spec:noop'] .secondary-line"),
      ).not.toBeNull();
    });

    it("toggles back to the visible commands on a second dispatch", async () => {
      const selectList = await openPalette();
      const queryElement = selectList.getQueryEditor().element;

      await lumine.commands.dispatch(queryElement, "command-palette:toggle-hidden-commands");
      await lumine.views.getNextUpdatePromise();
      expect(listedCommandNames()).toContain("command-palette-spec:hidden");

      await lumine.commands.dispatch(queryElement, "command-palette:toggle-hidden-commands");
      await lumine.views.getNextUpdatePromise();
      const names = listedCommandNames();
      expect(names).toContain("command-palette-spec:noop");
      expect(names).not.toContain("command-palette-spec:hidden");
    });
  });
});
