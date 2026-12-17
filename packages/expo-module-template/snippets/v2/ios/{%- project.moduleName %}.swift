<% const moduleArguments = [`"${project.name}"`]; -%>
<% if (project.features.includes('SharedObject')) moduleArguments.push(`classes: [${project.sharedObjectName}.self]`); -%>
<% if (project.features.includes('View')) moduleArguments.push(`views: [${project.viewName}.self]`); -%>
import ExpoModulesCore
<% if (usesSwiftUI) { -%>
import ExpoUI
<% } -%>

@ExpoModule(<%- moduleArguments.join(', ') %>)
public class <%- project.moduleName %>: Module {<% if (moduleSnippetsSwift.trim()) { %>
<%- moduleSnippetsSwift %>
<% } %>}
