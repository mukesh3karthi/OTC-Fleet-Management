// Presentation only: every control writes the existing page permission identifiers.
export const movementModules = registry => registry.filter(module =>
  module.parent === "intercarting" && module.key !== "intercarting.dashboard");

export function movementActionGroups(registry) {
  const modules = movementModules(registry);
  return ["access", "view", "add", "edit", "delete", "release", "export", "close"].map(key => ({
    key,
    name: key[0].toUpperCase() + key.slice(1),
    permissions: modules.flatMap(module => module.actions
      .filter(action => action.assignable !== false && (key === "access"
        ? module.key === "intercarting.movementEntry" && action.key === "view"
        : action.key === key && !(key === "view" && module.key === "intercarting.movementEntry")))
      .map(action => `${module.key}.${action.key}`)),
  }));
}

export function toggleMovementGroup(registry, selected, group) {
  const next = new Set(selected);
  const clear = group.permissions.every(permission => next.has(permission));
  for (const permission of group.permissions) {
    const moduleKey = permission.slice(0, permission.lastIndexOf("."));
    if (clear) {
      next.delete(permission);
      if (permission.endsWith(".view")) {
        for (const action of registry.find(module => module.key === moduleKey)?.actions || [])
          if (action.assignable !== false) next.delete(`${moduleKey}.${action.key}`);
      }
    } else {
      next.add(permission);
      next.add(`${moduleKey}.view`);
    }
  }
  return next;
}

export function applyIntercartingSection(registry, selected, action) {
  const next = new Set(selected);
  for (const module of registry.filter(module => module.key === "intercarting" || module.parent === "intercarting")) {
    for (const item of module.actions.filter(item => item.assignable !== false)) {
      const permission = `${module.key}.${item.key}`;
      if (action === "select" || (action === "view" && item.key === "view")) next.add(permission);
      else next.delete(permission);
    }
  }
  return next;
}
