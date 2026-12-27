pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "GalaxyTvStick"
include(":app")
include(":launcher") // GoSmart Home: ekran akèy box Android TV (app apa)
include(":signage") // BenPub: ekran piblisite pou biznis (app apa)
