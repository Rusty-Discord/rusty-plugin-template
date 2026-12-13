// Fields the build reads besides Rusty's own `Phoenix.Manifest`.
declare namespace Phoenix {
  interface Manifest {
    /// More people who worked on the plugin, in the same contributor format as `author`. Listed in
    /// the repository index and shown on the plugin's sheet.
    contributors?: string[];
    /// `"theme"` for a theme plugin, so Browse lists it with themes (Rusty builds that read it).
    type?: "theme";
  }
}
