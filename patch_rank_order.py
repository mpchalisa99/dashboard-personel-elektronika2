import re

with open("src/components/PersonnelTable.tsx", "r") as f:
    content = f.read()

# 1. Update the availablePangkat list to match the provided hierarchy exactly
new_available_pangkat = '["Marsekal", "Marsdya", "Marsda", "Marsma", "Kolonel", "Letkol", "Mayor", "Kapten", "Lettu", "Letda", "Peltu", "Pelda", "Serma", "Serka", "Sertu", "Serda", "Kopka", "Koptu", "Kopda", "Praka", "Pratu", "Prada"]'

# We need to replace the old list with the new one
old_pangkat_list_pattern = r'const availablePangkat = \[.*?\];'
content = re.sub(old_pangkat_list_pattern, f'const availablePangkat = {new_available_pangkat};', content)

# 2. Update the getRankIndex function array to match the provided hierarchy EXACTLY, in lowercase.
# Note: User provided "Pembantu Letnan Satu (Pelda)" and "Pembantu Letnan Dua (Peldau)" 
# but normally Pembantu Letnan Satu is Peltu and Pembantu Letnan Dua is Pelda. 
# We'll map the standard shortcodes and alternative spellings so they both work.

new_rank_array = '["marsekal", "marsdya", "marsda", "marsma", "kolonel", "letkol", "mayor", "kapten", "lettu", "letda", "peltu", "pembantu letnan satu", "pelda", "pembantu letnan dua", "peldau", "serma", "sersan mayor", "serka", "sersan kepala", "sertu", "sersan satu", "serda", "sersan dua", "kopka", "kopral kepala", "koptu", "kopral satu", "kopda", "kopral dua", "praka", "prajurit kepala", "pratu", "prajurit satu", "prada", "prajurit dua"]'

old_ranks_array_str = 'const ranks = ["marsdya", "marsda", "marsma", "kolonel", "letkol", "mayor", "kapten", "lettu", "letda", "peltu", "pembantu letnan satu", "pelda", "pembantu letnan dua", "serma", "sersan mayor", "serka", "sersan kepala", "sertu", "sersan satu", "serda", "sersan dua", "kopka", "kopral kepala", "koptu", "kopral satu", "kopda", "kopral dua", "praka", "prajurit kepala", "pratu", "prajurit satu", "prada", "prajurit dua"];'

content = content.replace(old_ranks_array_str, f'const ranks = {new_rank_array};')

with open("src/components/PersonnelTable.tsx", "w") as f:
    f.write(content)

