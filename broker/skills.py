"""Six public, editable insurance guides for the demo."""
from .catalog import DATA


class SkillLibrary:
    def __init__(self):
        self.entries={x["name"]:x for x in DATA["skills"]}

    def list(self):
        return [{k:v for k,v in x.items() if k!="guidance"} for x in self.entries.values()]

    def read(self,name):
        return self.entries[name]
