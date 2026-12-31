pluginManagement {
    repositories { google(); mavenCentral(); gradlePluginPortal() }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories { google(); mavenCentral() }
}
rootProject.name = "VxelzPlugin"
include(":vxelz-plugin", ":voxellive-key")
project(":vxelz-plugin").projectDir = file("apps/vxelz-plugin")
project(":voxellive-key").projectDir = file("apps/voxellive-key")
